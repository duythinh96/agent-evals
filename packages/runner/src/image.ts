import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RunnerConfig } from '@agent-evals/contracts'
import { Docker, IMAGE_REPO } from './docker.ts'

const TEMPLATE_URL = new URL('../../../runner/docker/Dockerfile.pi-runner.tpl', import.meta.url)

export function dockerfileTemplate(): string {
  return readFileSync(TEMPLATE_URL, 'utf8')
}

/** Mỗi lệnh cài thành một RUN; lệnh nhiều dòng được nối bằng `\`. */
export function renderDockerfile(cfg: RunnerConfig, template = dockerfileTemplate()): string {
  const install = cfg.installCommands.map((c) => `RUN ${c.trim().split(/\r?\n/).join(' \\\n    ')}`).join('\n')
  return template
    .replace('{{BASE_IMAGE}}', cfg.baseImage)
    .replace('{{APT_PACKAGES}}', cfg.aptPackages.join(' '))
    .replace('{{INSTALL_COMMANDS}}', install)
}

/** Tag đổi khi nội dung Dockerfile đổi; các trường chỉ dùng lúc chạy (model, timeout…) không làm build lại. */
export function imageTag(cfg: RunnerConfig, template = dockerfileTemplate()): string {
  const hash = createHash('sha256').update(renderDockerfile(cfg, template)).digest('hex').slice(0, 12)
  return `${IMAGE_REPO}:${hash}`
}

export async function buildImage(
  docker: Docker,
  cfg: RunnerConfig,
  opts: { onLine?: (line: string) => void; signal?: AbortSignal; noCache?: boolean } = {},
): Promise<{ tag: string; ok: boolean; error?: string }> {
  const tag = imageTag(cfg)
  const dir = mkdtempSync(join(tmpdir(), 'agent-evals-build-'))
  try {
    writeFileSync(join(dir, 'Dockerfile'), renderDockerfile(cfg))
    const args = ['build', '--progress', 'plain', '-t', tag]
    if (opts.noCache) args.push('--no-cache')
    args.push(dir)
    const r = await docker.exec(args, {
      onStdoutLine: opts.onLine,
      onStderrLine: opts.onLine,
      signal: opts.signal,
      timeoutMs: 30 * 60_000,
    })
    if (r.code === 0) return { tag, ok: true }
    const lastErr = r.stderr.split('\n').filter((l) => /ERROR|error:|failed/i.test(l)).slice(-5).join('\n')
    return { tag, ok: false, error: r.aborted ? 'Đã hủy' : lastErr || `docker build exit ${r.code}` }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export interface ImageMeta {
  piVersion: string
  packages: unknown[]
}

const metaCache = new Map<string, ImageMeta>()

/** Đọc phiên bản Pi và package đã cài trong image (cache theo tag). */
export async function readImageMeta(docker: Docker, tag: string): Promise<ImageMeta> {
  const cached = metaCache.get(tag)
  if (cached) return cached
  const r = await docker.run(
    ['run', '--rm', '--entrypoint', 'sh', tag, '-c', 'cat /opt/agent-evals/pi-version; echo "@@@"; cat /opt/agent-evals/image-settings.json'],
    { timeoutMs: 60_000 },
  )
  const [version = '', settings = '{}'] = r.stdout.split('@@@')
  let packages: unknown[] = []
  try {
    const parsed = JSON.parse(settings) as { packages?: unknown }
    if (Array.isArray(parsed.packages)) packages = parsed.packages
  } catch {
    // image-settings.json hỏng: coi như image không cài package nào.
  }
  const meta = { piVersion: version.trim().split('\n').at(-1) ?? 'unknown', packages }
  metaCache.set(tag, meta)
  return meta
}
