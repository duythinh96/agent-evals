import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HttpError } from '../http.ts'

export interface LintItem {
  severity: 'error' | 'warning' | 'info'
  /** Mã của agent-skill-evals, ví dụ `skill.size`. */
  id: string
  message: string
  fix?: string
  /** Đường dẫn tương đối trong thư mục skill (nếu có). */
  file?: string
}

export interface LintResult {
  ok: boolean
  errors: number
  warnings: number
  items: LintItem[]
}

const LINT_TIMEOUT_MS = 20_000

/** Tìm `dist/cli/init.mjs` của agent-skill-evals. Gói chỉ xuất `./agent`, `./assertions`, `./test-generator` nên không resolve được package.json. */
export function lintCliPath(): string {
  try {
    const entry = fileURLToPath(import.meta.resolve('agent-skill-evals/agent'))
    const cli = join(dirname(entry), '..', 'cli', 'init.mjs')
    if (existsSync(cli)) return resolve(cli)
  } catch {
    // rơi xuống tìm trong node_modules
  }
  let dir = dirname(fileURLToPath(import.meta.url))
  for (let i = 0; i < 8; i++, dir = dirname(dir)) {
    const cli = join(dir, 'node_modules', 'agent-skill-evals', 'dist', 'cli', 'init.mjs')
    if (existsSync(cli)) return cli
  }
  throw new HttpError(500, 'Chưa cài gói agent-skill-evals (npm install)')
}

interface RawDiagnostic {
  level?: string
  code?: string
  message?: string
  path?: string
  suggestion?: string
}

/**
 * Chỉ giữ lỗi về skill (`skill.*`). CLI còn kiểm tra Test Pack của promptfoo (`test_pack.*`, `budget.*`, `routing.*`),
 * không áp dụng cho app này vì app tự sinh và chạy test.
 */
export function parseLint(stdout: string, skillDir: string): LintResult {
  let raw: { diagnostics?: RawDiagnostic[] }
  try {
    raw = JSON.parse(stdout) as { diagnostics?: RawDiagnostic[] }
  } catch {
    throw new HttpError(500, 'Không đọc được kết quả kiểm tra skill')
  }
  const items: LintItem[] = (raw.diagnostics ?? [])
    .filter((d) => (d.code ?? '').startsWith('skill.'))
    .map((d) => {
      const severity = d.level === 'error' ? 'error' : d.level === 'warning' ? 'warning' : 'info'
      const rel = d.path ? relative(skillDir, d.path) : ''
      return {
        severity,
        id: d.code ?? 'unknown',
        message: d.message ?? '',
        ...(d.suggestion ? { fix: d.suggestion } : {}),
        // Đường dẫn ngoài thư mục skill (hoặc trỏ tới tệp không tồn tại) vẫn hiện, chỉ bỏ phần tuyệt đối.
        ...(rel && !rel.startsWith('..') ? { file: rel } : {}),
      }
    })
  const errors = items.filter((i) => i.severity === 'error').length
  const warnings = items.filter((i) => i.severity === 'warning').length
  return { ok: errors === 0, errors, warnings, items }
}

/** Chạy `agent-skill-evals check <skillDir> --json`: tĩnh, không gọi agent, không qua shell. */
export function lintSkill(skillDir: string): Promise<LintResult> {
  const cli = lintCliPath()
  return new Promise((resolvePromise, reject) => {
    execFile(
      process.execPath,
      [cli, 'check', skillDir, '--json'],
      { cwd: skillDir, timeout: LINT_TIMEOUT_MS, maxBuffer: 2 * 1024 * 1024, env: { PATH: process.env.PATH ?? '' } },
      (error, stdout, stderr) => {
        // Exit 1 khi có lỗi là bình thường; chỉ coi là hỏng khi không có JSON.
        if (!stdout.trim()) return reject(new HttpError(500, `Kiểm tra skill thất bại: ${(error?.message ?? stderr).slice(0, 300)}`))
        try {
          resolvePromise(parseLint(stdout, skillDir))
        } catch (e) {
          reject(e)
        }
      },
    )
  })
}
