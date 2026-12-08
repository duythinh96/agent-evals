import { aggregateSkill } from '@agent-evals/evaluator'
import type { EvalRecord, RunReport, SkillSteps, TrialResult } from '@agent-evals/contracts'

const MAX_FAILING_PER_SUITE = 4
const MAX_FINAL_TEXT = 800
const MAX_STEPS_SHOWN = 15
const TREND_RUNS = 10

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

/** Trial đáng đưa cho agent đọc: trượt success, sai trigger hoặc thiếu bước; lỗi hạ tầng không phải bằng chứng về skill. */
function isInteresting(t: TrialResult): boolean {
  if (t.status === 'error' || t.status === 'cancelled') return false
  if (t.success === false) return true
  if (t.expectTrigger === 'must' && !t.triggered) return true
  if (t.expectTrigger === 'must_not' && t.triggered) return true
  return !!t.process && t.process.score < 1
}

export function pickFailingTrials(trials: TrialResult[]) {
  const perSuite = new Map<string, number>()
  const out = []
  for (const t of trials.filter(isInteresting)) {
    const n = perSuite.get(t.suite) ?? 0
    if (n >= MAX_FAILING_PER_SUITE) continue
    perSuite.set(t.suite, n + 1)
    out.push({
      suite: t.suite,
      category: t.category,
      prompt: cut(t.prompt, 400),
      expectTrigger: t.expectTrigger,
      triggered: t.triggered,
      failedChecks: t.successChecks.filter((c) => c.ok === false && !c.optional).map((c) => ({ name: c.name, detail: cut(c.detail, 200) })),
      process: t.process ? { score: t.process.score, missing: t.process.missing, forbiddenHits: t.process.forbiddenHits } : null,
      toolCalls: t.steps.slice(0, MAX_STEPS_SHOWN).map((s) => `${s.tool} ${cut(s.argsSummary, 80)}`),
      finalText: cut(t.finalText, MAX_FINAL_TEXT),
    })
  }
  return out
}

export interface SummaryInput {
  skill: string
  generatedAt: string
  run: {
    id: string
    createdAt: string
    status: RunReport['status']
    error: string | null
    model: string | null
    skillHash: string | null
    generator: string
    suites: string[]
    repeats: number
    prompts: Record<string, number | undefined>
  }
  scores: RunReport['scores']
  byCategory: RunReport['byCategory']
  bySuite: RunReport['bySuite']
  totals: RunReport['totals']
  trend: { runId: string; createdAt: string; overall: number | null; grade: string | null; model: string | null }[]
  sources: {
    pi: { trials: number; scoredTrials: number; infrastructureErrors: number }
    claudeEval: { enabled: boolean; hasRecords: boolean; error: string | null }
  }
  records: EvalRecord[]
  failingTrials: ReturnType<typeof pickFailingTrials>
  expectedSteps: { id: string; description: string | undefined; tool: string }[] | null
}

/** Gói số liệu của một run thành một tệp để agent đọc (không dán số liệu thô vào prompt). */
export function buildSummaryInput(a: {
  run: RunReport
  runs: RunReport[]
  trials: TrialResult[]
  allSkillTrials: TrialResult[]
  records: EvalRecord[]
  steps: SkillSteps | null
  claudeEvalError?: string | null
  now?: string
}): SummaryInput {
  const { run, trials } = a
  const agg = aggregateSkill(run.skill, a.runs, a.allSkillTrials)
  const scored = trials.filter((t) => t.status !== 'error' && t.status !== 'cancelled' && t.success !== null)
  return {
    skill: run.skill,
    generatedAt: a.now ?? new Date().toISOString(),
    run: {
      id: run.id,
      createdAt: run.createdAt,
      status: run.status,
      error: run.error ?? null,
      model: run.env?.model ?? null,
      skillHash: run.env?.skillHash ?? null,
      generator: run.config.generator,
      suites: run.config.suites,
      repeats: run.config.repeats,
      prompts: run.config.categories,
    },
    scores: run.scores,
    byCategory: run.byCategory,
    bySuite: run.bySuite,
    totals: run.totals,
    trend: agg.trend.slice(-TREND_RUNS).map((t) => ({ runId: t.runId, createdAt: t.createdAt, overall: t.overall, grade: t.grade, model: t.model })),
    sources: {
      pi: { trials: trials.length, scoredTrials: scored.length, infrastructureErrors: trials.filter((t) => t.status === 'error').length },
      claudeEval: {
        enabled: run.config.claudeEval?.enabled === true,
        hasRecords: a.records.some((r) => r.source === 'claude-eval'),
        error: a.claudeEvalError ?? null,
      },
    },
    records: a.records,
    failingTrials: pickFailingTrials(trials),
    expectedSteps: a.steps ? a.steps.steps.map((s) => ({ id: s.id, description: s.description, tool: s.match.tool })) : null,
  }
}

/** Run không có dữ liệu chấm được từ nguồn nào thì không đáng gọi agent. */
export function hasScorableData(input: SummaryInput): boolean {
  return input.sources.pi.scoredTrials > 0 || input.records.some((r) => r.score !== null)
}
