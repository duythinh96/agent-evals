import {
  CATEGORY_INFO,
  CRITERIA,
  ROBUSTNESS_CATEGORIES,
  WEIGHTS,
  gradeFor,
  type BreakdownRow,
  type Criterion,
  type CriterionScore,
  type PromptCategory,
  type RunTotals,
  type Scores,
  type TrialResult,
} from '@agent-evals/contracts'
import { mean, round1, wilson } from './stats.ts'

const counts = (t: TrialResult, c: Criterion) => CATEGORY_INFO[t.category].countsFor.includes(c)
/** Lỗi hạ tầng hoặc bị hủy: không nói gì về skill. */
const infra = (t: TrialResult) => t.status === 'error' || t.status === 'cancelled'

/** Trial không đưa vào mẫu trigger: lỗi hạ tầng, bị hủy hoặc hết giờ. */
const noTrigger = (t: TrialResult) => infra(t) || t.status === 'timeout'

function rate(k: number, n: number, detail?: string): CriterionScore | null {
  if (n === 0) return null
  return { score: round1((k / n) * 100), n, ci: wilson(k, n), ...(detail ? { detail } : {}) }
}

/** Trial "đạt" theo nghĩa robustness/consistency. */
function passed(t: TrialResult): boolean {
  if (t.category === 'vague') return t.status === 'ok'
  return t.success ?? t.status === 'ok'
}

export function scoreTrials(trials: TrialResult[]): Scores {
  const succ = trials.filter((t) => counts(t, 'success') && !infra(t) && t.success !== null)
  const success = rate(succ.filter((t) => t.success).length, succ.length)

  const proc = trials.filter((t) => counts(t, 'process') && !infra(t) && t.process !== null)
  const process: CriterionScore | null = proc.length
    ? { score: round1(mean(proc.map((t) => t.process!.score)) * 100), n: proc.length }
    : null

  const trig = trials.filter((t) => !noTrigger(t))
  const must = trig.filter((t) => t.expectTrigger === 'must')
  const mustNot = trig.filter((t) => t.expectTrigger === 'must_not')
  const recall = must.length ? must.filter((t) => t.triggered).length / must.length : null
  const specificity = mustNot.length ? mustNot.filter((t) => !t.triggered).length / mustNot.length : null
  const sides = [recall, specificity].filter((x): x is number => x !== null)
  const trigger: CriterionScore | null = sides.length
    ? {
        score: round1(mean(sides) * 100),
        n: must.length + mustNot.length,
        // Wilson CI cho trigger rate (recall) trên các trial bắt buộc nạp skill.
        ...(must.length ? { ci: wilson(must.filter((t) => t.triggered).length, must.length) } : {}),
        detail: `recall ${recall === null ? 'N/A' : round1(recall * 100)}% · specificity ${specificity === null ? 'N/A' : round1(specificity * 100)}%`,
      }
    : null

  const rob = trials.filter((t) => ROBUSTNESS_CATEGORIES.includes(t.category) && !infra(t))
  const robustness = rate(rob.filter(passed).length, rob.length)

  const eff = trials.filter((t) => counts(t, 'efficiency') && t.efficiency !== null)
  const efficiency: CriterionScore | null = eff.length ? { score: round1(mean(eff.map((t) => t.efficiency!)) * 100), n: eff.length } : null

  const criteria = { success, process, trigger, robustness, efficiency }
  const present = CRITERIA.filter((c) => criteria[c] !== null)
  const wsum = present.reduce((a, c) => a + WEIGHTS[c], 0)
  const overall = wsum ? round1(present.reduce((a, c) => a + WEIGHTS[c] * criteria[c]!.score, 0) / wsum) : null

  // Độ ổn định: nhóm theo (suite, prompt) có ≥ 2 lần lặp, tỉ lệ nhóm cho cùng kết quả.
  const groups = new Map<string, boolean[]>()
  for (const t of trials) {
    if (infra(t)) continue
    const k = `${t.suite}\u0000${t.promptId}`
    groups.set(k, [...(groups.get(k) ?? []), passed(t)])
  }
  const multi = [...groups.values()].filter((g) => g.length > 1)
  const consistency = multi.length ? round1((multi.filter((g) => g.every((x) => x === g[0])).length / multi.length) * 100) : null

  return {
    criteria,
    overall,
    grade: overall === null ? null : gradeFor(overall),
    triggerRate: recall === null ? null : round1(recall * 100),
    falsePositiveRate: specificity === null ? null : round1((1 - specificity) * 100),
    successRate: success?.score ?? null,
    consistency,
  }
}

/** Phân rã: success/process chỉ tính trên loại prompt áp dụng tiêu chí đó (prompt không liên quan không có "thành công"). */
function breakdown(trials: TrialResult[]): BreakdownRow {
  const succ = trials.filter((t) => counts(t, 'success') && t.success !== null && t.status !== 'cancelled')
  const trig = trials.filter((t) => !noTrigger(t) && (t.expectTrigger === 'must' || t.expectTrigger === 'must_not'))
  const proc = trials.filter((t) => counts(t, 'process') && t.process !== null && !infra(t))
  return {
    trials: trials.length,
    success: succ.length ? round1((succ.filter((t) => t.success).length / succ.length) * 100) : null,
    triggerOk: trig.length ? round1((trig.filter((t) => t.triggered === (t.expectTrigger === 'must')).length / trig.length) * 100) : null,
    process: proc.length ? round1(mean(proc.map((t) => t.process!.score)) * 100) : null,
    costUsd: trials.reduce((a, t) => a + t.usage.costUsd, 0),
  }
}

export interface RunScoring {
  scores: Scores
  byCategory: Partial<Record<PromptCategory, BreakdownRow>>
  bySuite: Record<string, BreakdownRow>
  totals: RunTotals
}

export function scoreRun(trials: TrialResult[]): RunScoring {
  const byCategory: Partial<Record<PromptCategory, BreakdownRow>> = {}
  const bySuite: Record<string, BreakdownRow> = {}
  for (const cat of new Set(trials.map((t) => t.category))) byCategory[cat] = breakdown(trials.filter((t) => t.category === cat))
  for (const s of new Set(trials.map((t) => t.suite))) bySuite[s] = breakdown(trials.filter((t) => t.suite === s))
  return {
    scores: scoreTrials(trials),
    byCategory,
    bySuite,
    totals: {
      trials: trials.length,
      errors: trials.filter((t) => t.status === 'error' || t.status === 'timeout').length,
      costUsd: trials.reduce((a, t) => a + t.usage.costUsd, 0),
      tokens: trials.reduce((a, t) => a + t.usage.totalTokens, 0),
      durationMs: trials.reduce((a, t) => a + t.durationMs, 0),
    },
  }
}
