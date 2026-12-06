import type { ProcessSpec, StepMatcher } from '@agent-evals/contracts'

export interface ObservedCall {
  name: string
  argsText: string
}

export interface ProcessResult {
  score: number
  matched: string[]
  missing: string[]
  forbiddenHits: string[]
}

export const FORBIDDEN_PENALTY = 0.25

/** `tool` là tên tool, `*`, hoặc nhiều tên ngăn bởi `|` (ví dụ `write|edit`). */
export function matches(call: ObservedCall, m: StepMatcher): boolean {
  if (m.tool !== '*' && !m.tool.split('|').includes(call.name)) return false
  if (!m.argMatches) return true
  return new RegExp(m.argMatches).test(call.argsText)
}

/**
 * strict: LCS giữa chuỗi tool call và các bước bắt buộc theo thứ tự.
 * partial: tỉ lệ bước bắt buộc xuất hiện ở bất kỳ vị trí nào.
 * Mỗi lần vi phạm bước cấm trừ 0.25, sàn 0. Trả về null khi không có bước bắt buộc.
 */
export function scoreProcess(calls: ObservedCall[], spec: ProcessSpec): ProcessResult | null {
  const required = spec.steps.filter((s) => !s.optional)
  if (required.length === 0) return null

  let matchedIds: string[]
  if (spec.order === 'partial') {
    matchedIds = required.filter((s) => calls.some((c) => matches(c, s.match))).map((s) => s.id)
  } else {
    const n = calls.length
    const m = required.length
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        dp[i]![j] = matches(calls[i - 1]!, required[j - 1]!.match)
          ? dp[i - 1]![j - 1]! + 1
          : Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!)
      }
    }
    // Truy vết để biết bước nào khớp.
    matchedIds = []
    let i = n
    let j = m
    while (i > 0 && j > 0) {
      if (matches(calls[i - 1]!, required[j - 1]!.match) && dp[i]![j] === dp[i - 1]![j - 1]! + 1) {
        matchedIds.unshift(required[j - 1]!.id)
        i--
        j--
      } else if (dp[i - 1]![j]! >= dp[i]![j - 1]!) i--
      else j--
    }
  }

  const hitCounts = spec.forbidden.map((f) => ({ id: f.id, count: calls.filter((c) => matches(c, f.match)).length }))
  const forbiddenHits = hitCounts.filter((h) => h.count > 0).map((h) => h.id)
  const violations = hitCounts.reduce((a, h) => a + h.count, 0)
  const raw = matchedIds.length / required.length - FORBIDDEN_PENALTY * violations
  return {
    score: Math.max(0, raw),
    matched: matchedIds,
    missing: required.map((s) => s.id).filter((id) => !matchedIds.includes(id)),
    forbiddenHits,
  }
}
