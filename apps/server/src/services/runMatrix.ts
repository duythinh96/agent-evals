import type { BreakdownRow, PromptCategory, TrialResult } from '@agent-evals/contracts'
import { scoreRun } from '@agent-evals/evaluator'

/** Ma trận case × loại prompt: mỗi ô dùng đúng logic phân rã của Evaluator trên các trial của ô đó. */
export type CaseCategoryMatrix = Record<string, Partial<Record<PromptCategory, BreakdownRow>>>

export function caseCategoryMatrix(trials: TrialResult[]): CaseCategoryMatrix {
  const cells = new Map<string, TrialResult[]>()
  for (const t of trials) {
    const key = `${t.suite}\u0000${t.category}`
    cells.set(key, [...(cells.get(key) ?? []), t])
  }
  const out: CaseCategoryMatrix = {}
  for (const [key, list] of cells) {
    const [suite = '', category = ''] = key.split('\u0000')
    const row = scoreRun(list).bySuite[suite]
    if (row) (out[suite] ??= {})[category as PromptCategory] = row
  }
  return out
}
