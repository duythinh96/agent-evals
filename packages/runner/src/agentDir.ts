import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const CONTAINER_AGENT_DIR = '/root/.pi/agent'

/** Đổi localhost/127.0.0.1/0.0.0.0 trong URL thành host.docker.internal. */
export function rewriteLocalhostUrls(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1|0\.0\.0\.0)(?=[:/]|$)/i, '$1host.docker.internal')
  if (Array.isArray(value)) return value.map(rewriteLocalhostUrls)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewriteLocalhostUrls(v)]))
  return value
}

export function readJson(file: string): Record<string, unknown> | null {
  if (!existsSync(file)) return null
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
}

/**
 * Chuẩn bị thư mục agent của Pi để copy vào container:
 * settings.json của người dùng nhưng `packages` lấy theo image (tránh Pi tự cài package thiếu lúc khởi động),
 * models.json (đổi localhost nếu bật), auth.json nếu có.
 */
export function stageAgentDir(opts: { piConfigDir: string; outDir: string; imagePackages: unknown[]; rewriteLocalhost: boolean }): string {
  const dir = join(opts.outDir, 'agent')
  mkdirSync(dir, { recursive: true })
  const settings = readJson(join(opts.piConfigDir, 'settings.json')) ?? {}
  const merged = { ...settings, packages: opts.imagePackages }
  writeFileSync(join(dir, 'settings.json'), JSON.stringify(merged, null, 2))
  const models = readJson(join(opts.piConfigDir, 'models.json'))
  if (models) writeFileSync(join(dir, 'models.json'), JSON.stringify(opts.rewriteLocalhost ? rewriteLocalhostUrls(models) : models, null, 2))
  const auth = join(opts.piConfigDir, 'auth.json')
  if (existsSync(auth)) writeFileSync(join(dir, 'auth.json'), readFileSync(auth), { mode: 0o600 })
  return dir
}

export function readEnvJson(piConfigDir: string): Record<string, string> {
  const env = readJson(join(piConfigDir, 'env.json'))
  if (!env) return {}
  return Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''))
}
