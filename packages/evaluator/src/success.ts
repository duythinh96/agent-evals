import type { CheckResult, SuccessCheck } from '@agent-evals/contracts'

/** Kết quả check do runner chạy trong container, theo vị trí trong `expect.success`. */
export interface ExternalCheck {
  index: number
  ok: boolean
  detail: string
}

export function checkName(c: SuccessCheck): string {
  if (c.name) return c.name
  switch (c.type) {
    case 'file_exists':
      return `file_exists ${c.path}`
    case 'file_contains':
      return `file_contains ${c.path} /${c.pattern}/`
    case 'command':
      return `command ${c.run}`
    case 'output_matches':
      return `${c.negate ? 'output_not_matches' : 'output_matches'} /${c.pattern}/`
    case 'judge':
      return 'judge'
  }
}

/** Check cần runner chạy trong container (đọc workspace hoặc chạy lệnh). */
export function needsRunner(c: SuccessCheck): boolean {
  return c.type === 'file_exists' || c.type === 'file_contains' || c.type === 'command'
}

export function evaluateSuccess(
  checks: SuccessCheck[],
  external: ExternalCheck[],
  finalText: string,
): { results: CheckResult[]; success: boolean | null } {
  const results: CheckResult[] = checks.map((c, index) => {
    const base = { name: checkName(c), optional: c.optional ?? false }
    if (c.type === 'output_matches') {
      // `m`: ^ và $ theo từng dòng; `s`: dấu chấm khớp cả xuống dòng, vì câu trả lời thường liệt kê ý trên nhiều dòng.
      const hit = new RegExp(c.pattern, 'ms').test(finalText)
      const ok = c.negate ? !hit : hit
      return { ...base, ok, detail: ok ? '' : 'Câu trả lời cuối không khớp' }
    }
    if (c.type === 'judge') return { ...base, ok: null, detail: 'LLM judge chưa hỗ trợ (N/A)' }
    const ext = external.find((e) => e.index === index)
    if (!ext) return { ...base, ok: false, detail: 'Không có kết quả từ runner' }
    return { ...base, ok: ext.ok, detail: ext.detail }
  })
  const scored = results.filter((r) => !r.optional && r.ok !== null)
  return { results, success: scored.length === 0 ? null : scored.every((r) => r.ok === true) }
}
