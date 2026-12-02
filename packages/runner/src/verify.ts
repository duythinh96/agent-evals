import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RunnerConfig } from '@agent-evals/contracts'
import { CONTAINER_AGENT_DIR, readEnvJson, readJson, stageAgentDir } from './agentDir.ts'
import { Docker, LABEL_CREATED, LABEL_RUN } from './docker.ts'
import { imageTag, readImageMeta } from './image.ts'
import { tailLines } from './proc.ts'
import { piThinkingArgs } from './trial.ts'

export interface VerifyStep {
  name: string
  ok: boolean
  command?: string
  exitCode?: number | null
  output: string
}

export interface VerifyOptions {
  piConfigDir: string
  /** Gọi model thật bằng một prompt ngắn (tốn token). */
  probeModel?: boolean
  onStep?: (s: VerifyStep) => void
  signal?: AbortSignal
}

/** Kiểm tra cấu hình: Docker, image, Pi + package trong container, (tùy chọn) gọi model. */
export async function verifyConfig(docker: Docker, cfg: RunnerConfig, opts: VerifyOptions): Promise<{ ok: boolean; steps: VerifyStep[] }> {
  const steps: VerifyStep[] = []
  const push = (s: VerifyStep) => {
    steps.push(s)
    opts.onStep?.(s)
    return s.ok
  }

  const ping = await docker.ping()
  if (!push({ name: 'Docker daemon', ok: ping.ok, command: 'docker version', output: ping.ok ? `Server ${ping.version}` : ping.error ?? '' })) return { ok: false, steps }

  const tag = imageTag(cfg)
  const exists = await docker.imageExists(tag)
  if (!push({ name: 'Image', ok: exists, output: exists ? tag : `Chưa có image ${tag}. Bấm "Build image" trước.` })) return { ok: false, steps }

  const meta = await readImageMeta(docker, tag)
  const tmp = mkdtempSync(join(tmpdir(), 'agent-evals-verify-'))
  let id: string | null = null
  try {
    const agentDir = stageAgentDir({ piConfigDir: opts.piConfigDir, outDir: tmp, imagePackages: meta.packages, rewriteLocalhost: cfg.rewriteLocalhost })
    id = await docker.create({ image: tag, labels: { [LABEL_RUN]: 'verify', [LABEL_CREATED]: String(Date.now()) }, addHost: cfg.rewriteLocalhost })
    await docker.cp(id, `${agentDir}/.`, CONTAINER_AGENT_DIR)
    await docker.start(id)
    const env = readEnvJson(opts.piConfigDir)

    const exec = async (name: string, cmd: string[], timeoutMs = 120_000, check?: (out: string) => string | null) => {
      const r = await docker.execIn(id!, cmd, { env, timeoutMs, signal: opts.signal })
      const out = `${r.stdout}\n${r.stderr}`.trim()
      const problem = r.code !== 0 ? `exit ${r.code}` : check?.(out) ?? null
      return push({ name, ok: problem === null, command: cmd.join(' '), exitCode: r.code, output: tailLines(problem && r.code === 0 ? `${problem}\n${out}` : out, 50) })
    }

    if (!(await exec('pi --version', ['pi', '--version']))) return { ok: false, steps }
    await exec('pi list', ['pi', 'list'], 120_000, (out) => (/pi-ext/i.test(out) ? null : 'Không thấy pi-ext trong danh sách package đã cài'))
    const settings = readJson(join(opts.piConfigDir, 'settings.json'))
    const model = cfg.model ?? (typeof settings?.defaultModel === 'string' ? settings.defaultModel : undefined)
    if (model) {
      const bare = model.split('/').at(-1)!
      await exec(`Model ${model}`, ['pi', '--list-models', bare], 60_000, (out) => (out.includes(bare) ? null : `Model ${model} không có trong danh sách của Pi`))
    }
    if (opts.probeModel) {
      await exec(
        'Gọi model',
        ['pi', '-p', '--mode', 'json', '--no-session', ...piThinkingArgs(cfg), ...cfg.piArgs, ...(cfg.model ? ['--model', cfg.model] : []), '--', 'Reply with exactly: OK'],
        cfg.timeoutSec * 1000,
        (out) => (/"stopReason":"error"/.test(out) ? 'Model trả lỗi (stopReason=error), xem output' : /"type":"agent_settled"/.test(out) ? null : 'Không thấy agent_settled'),
      )
    }
  } catch (e) {
    push({ name: 'Container', ok: false, output: (e as Error).message })
  } finally {
    if (id) await docker.rm(id)
    rmSync(tmp, { recursive: true, force: true })
  }
  return { ok: steps.every((s) => s.ok), steps }
}
