import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  envJson,
  piSettingsJson,
  runnerConfig,
  type PiConfigUpdate,
  type PiConfigView,
  type RunnerConfig,
} from '@agent-evals/contracts'
import { defaultRunnerConfig, imageTag, PI_PACKAGE, runProcess } from '@agent-evals/runner'
import { HttpError } from '../http.ts'

const file = (dir: string, name: string) => join(dir, name)

/** Giá trị thay cho secret khi trả về UI; khi lưu, giá trị này được thay lại bằng secret cũ. */
export const SECRET_MASK = '********'
const SECRET_KEY = /key|token|secret|password|authorization|credential/i

/** Che giá trị chuỗi của khóa trông giống secret (apiKey, headers.Authorization…). */
export function maskSecrets(v: unknown, key = ''): unknown {
  if (typeof v === 'string') return SECRET_KEY.test(key) && v !== '' ? SECRET_MASK : v
  if (Array.isArray(v)) return v.map((x) => maskSecrets(x, key))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskSecrets(x, SECRET_KEY.test(key) ? key : k)]))
  return v
}

/** Thay SECRET_MASK trong bản mới bằng giá trị cùng vị trí của bản cũ. */
export function restoreSecrets(next: unknown, prev: unknown): unknown {
  if (next === SECRET_MASK) return typeof prev === 'string' ? prev : next
  if (Array.isArray(next)) return next.map((x, i) => restoreSecrets(x, Array.isArray(prev) ? prev[i] : undefined))
  if (next && typeof next === 'object') {
    const p = prev && typeof prev === 'object' ? (prev as Record<string, unknown>) : {}
    return Object.fromEntries(Object.entries(next).map(([k, x]) => [k, restoreSecrets(x, p[k])]))
  }
  return next
}

function readJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    throw new HttpError(500, `Không đọc được ${path}: ${(e as Error).message}`)
  }
}

function writeJson(path: string, value: unknown, mode?: number): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, mode ? { mode } : undefined)
}

export function readRunnerConfig(dir: string): RunnerConfig {
  const p = file(dir, 'runner.json')
  if (!existsSync(p)) return defaultRunnerConfig()
  const r = runnerConfig.safeParse(readJsonFile(p))
  if (!r.success) throw new HttpError(500, `runner.json không hợp lệ: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
  return r.data
}

export function readSettings(dir: string): Record<string, unknown> {
  const p = file(dir, 'settings.json')
  return existsSync(p) ? piSettingsJson.parse(readJsonFile(p)) : {}
}

export function readEnvKeys(dir: string): string[] {
  const p = file(dir, 'env.json')
  return existsSync(p) ? Object.keys(envJson.parse(readJsonFile(p))) : []
}

export function readPiConfig(dir: string): Omit<PiConfigView, 'imageExists'> {
  mkdirSync(dir, { recursive: true })
  const models = file(dir, 'models.json')
  const runner = readRunnerConfig(dir)
  return {
    settings: maskSecrets(readSettings(dir)) as Record<string, unknown>,
    models: existsSync(models) ? (maskSecrets(piSettingsJson.parse(readJsonFile(models))) as Record<string, unknown>) : null,
    runner,
    auth: { present: existsSync(file(dir, 'auth.json')) },
    envKeys: readEnvKeys(dir),
    imageTag: imageTag(runner),
  }
}

export function updatePiConfig(dir: string, u: PiConfigUpdate): void {
  mkdirSync(dir, { recursive: true })
  const prevJson = (name: string) => (existsSync(file(dir, name)) ? readJsonFile(file(dir, name)) : undefined)
  if (u.settings) writeJson(file(dir, 'settings.json'), restoreSecrets(u.settings, prevJson('settings.json')))
  if (u.models === null) rmSync(file(dir, 'models.json'), { force: true })
  else if (u.models) writeJson(file(dir, 'models.json'), restoreSecrets(u.models, prevJson('models.json')), 0o600)
  if (u.runner) writeJson(file(dir, 'runner.json'), u.runner)
  if (u.auth === null) rmSync(file(dir, 'auth.json'), { force: true })
  else if (typeof u.auth === 'string') {
    try {
      JSON.parse(u.auth)
    } catch {
      throw new HttpError(400, 'auth.json phải là JSON hợp lệ')
    }
    writeFileSync(file(dir, 'auth.json'), u.auth, { mode: 0o600 })
  }
  if (u.env) {
    const p = file(dir, 'env.json')
    const current = existsSync(p) ? envJson.parse(readJsonFile(p)) : {}
    for (const [k, v] of Object.entries(u.env)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new HttpError(400, `Tên biến không hợp lệ: ${k}`)
      if (v === '') delete current[k]
      else current[k] = v
    }
    writeJson(p, current, 0o600)
  }
}

export async function hostPiVersion(): Promise<string | null> {
  const r = await runProcess('pi', ['--version'], { timeoutMs: 20_000 }).catch(() => null)
  const v = r?.code === 0 ? r.stdout.trim().split('\n').at(-1)?.trim() : undefined
  return v && /^\d+\.\d+\.\d+/.test(v) ? v : null
}

/**
 * Lấy settings.json, models.json (và auth.json nếu được yêu cầu) từ ~/.pi/agent của máy làm giá trị khởi đầu.
 * Đồng thời ghim phiên bản Pi trong runner.json theo bản đang cài trên máy.
 */
export async function importFromHost(dir: string, hostPiDir: string, opts: { includeAuth: boolean; piVersion: string | null }): Promise<string[]> {
  mkdirSync(dir, { recursive: true })
  const copied: string[] = []
  for (const name of ['settings.json', 'models.json', ...(opts.includeAuth ? ['auth.json'] : [])]) {
    const src = join(hostPiDir, name)
    if (existsSync(src)) {
      copyFileSync(src, file(dir, name))
      copied.push(name)
    }
  }
  if (opts.piVersion) {
    const cfg = readRunnerConfig(dir)
    const installCommands = cfg.installCommands.map((c) => c.replace(new RegExp(`${PI_PACKAGE.replace('/', '\\/')}@[^\\s]+`), `${PI_PACKAGE}@${opts.piVersion}`))
    writeJson(file(dir, 'runner.json'), { ...cfg, piVersion: opts.piVersion, installCommands })
    copied.push(`runner.json (Pi ${opts.piVersion})`)
  }
  return copied
}
