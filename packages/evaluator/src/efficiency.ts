import type { Budget } from '@agent-evals/contracts'
import { mean } from './stats.ts'

export interface EfficiencyInput {
  totalTokens: number
  costUsd: number
  durationMs: number
  toolCalls: number
}

/** mean(min(1, budget/thực tế)) trên các budget có khai báo; null khi không có budget nào. */
export function efficiencyScore(actual: EfficiencyInput, budget: Budget): number | null {
  const parts: number[] = []
  const ratio = (b: number | undefined, a: number) => {
    if (b === undefined) return
    parts.push(a <= 0 ? 1 : Math.min(1, b / a))
  }
  ratio(budget.maxTokens, actual.totalTokens)
  ratio(budget.maxCostUsd, actual.costUsd)
  ratio(budget.maxDurationSec, actual.durationMs / 1000)
  ratio(budget.maxToolCalls, actual.toolCalls)
  return parts.length ? mean(parts) : null
}
