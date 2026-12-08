import type { EvalRecord, RunReport, TrialResult } from '@agent-evals/contracts'

const MAX_REASONS = 6

/**
 * Chiếu trial Pi thành record chung, mỗi suite (case) một dòng. Điểm là tỉ lệ trial chấm được đạt Success;
 * trial `error` (lỗi hạ tầng) không tính, nên toàn lỗi → passed/score null (không đủ dữ liệu).
 */
export function projectPiRecords(run: RunReport, trials: TrialResult[], createdAt = new Date().toISOString()): EvalRecord[] {
  const bySuite = new Map<string, TrialResult[]>()
  for (const t of trials) bySuite.set(t.suite, [...(bySuite.get(t.suite) ?? []), t])
  return [...bySuite.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([suite, list]) => {
      const scored = list.filter((t) => t.status !== 'error' && t.status !== 'cancelled' && t.success !== null)
      const passedCount = scored.filter((t) => t.success === true).length
      const reasons: string[] = []
      for (const t of list) {
        if (t.status === 'error') reasons.push(`lỗi hạ tầng: ${t.error ?? 'không rõ'}`)
        else if (t.success === false) {
          const failed = t.successChecks.filter((c) => c.ok === false && !c.optional).map((c) => (c.detail ? `${c.name} (${c.detail})` : c.name))
          reasons.push(`trượt [${t.category}]: ${failed.join('; ') || 'không rõ check nào'}`)
        }
        if (t.status === 'ok' && t.expectTrigger === 'must' && !t.triggered) reasons.push(`không nạp skill [${t.category}]`)
      }
      const unique = [...new Set(reasons)].slice(0, MAX_REASONS)
      const costUsd = list.reduce((a, t) => a + t.usage.costUsd, 0)
      return {
        runId: run.id,
        skill: run.skill,
        source: 'pi' as const,
        case: suite,
        passed: scored.length ? passedCount === scored.length : null,
        score: scored.length ? passedCount / scored.length : null,
        scoreWithout: null,
        delta: null,
        runs: list.length,
        detail: {
          reasons: unique,
          prompts: [...new Set(list.map((t) => t.prompt))].slice(0, 10),
          costUsd,
          scoredTrials: scored.length,
          totalTrials: list.length,
        },
        createdAt,
      }
    })
}
