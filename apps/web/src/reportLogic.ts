import type { PromptCategory, RunReport, Scores, TrialResult } from './types.ts'

/** Kết quả một trial dưới góc nhìn người đọc report: lỗi hạ tầng không phải đạt/trượt của skill. */
export type Outcome = 'ok' | 'fail' | 'infra' | 'cancelled'

export function trialOutcome(t: TrialResult): Outcome {
  if (t.status === 'error') return 'infra'
  if (t.status === 'cancelled') return 'cancelled'
  if (t.status === 'timeout') return 'fail'
  if (t.success !== null) return t.success ? 'ok' : 'fail'
  // Prompt không chấm success: đúng khi trigger khớp kỳ vọng.
  if (t.expectTrigger === 'must' || t.expectTrigger === 'must_not') return t.triggered === (t.expectTrigger === 'must') ? 'ok' : 'fail'
  return 'ok'
}

export const OUTCOME_LABEL: Record<Outcome, string> = {
  ok: 'đạt',
  fail: 'trượt',
  infra: 'lỗi hạ tầng',
  cancelled: 'đã hủy',
}

/** Trạng thái một ô của lưới: `nodata` khi mọi trial trong ô đều là lỗi hạ tầng. */
export type CellState = 'ok' | 'fail' | 'nodata' | 'cancelled'

export interface GridCell {
  suite: string
  category: PromptCategory
  state: CellState
  ok: number
  fail: number
  infra: number
  cancelled: number
  trials: TrialResult[]
}

export function cellState(c: Pick<GridCell, 'ok' | 'fail' | 'infra' | 'cancelled'>): CellState {
  if (c.fail > 0) return 'fail'
  if (c.ok > 0) return 'ok'
  if (c.infra > 0) return 'nodata'
  return 'cancelled'
}

export interface Grid {
  suites: string[]
  categories: PromptCategory[]
  cells: Map<string, GridCell>
}

export const cellKey = (suite: string, category: string) => `${suite}\u0000${category}`

export function buildGrid(trials: TrialResult[]): Grid {
  const cells = new Map<string, GridCell>()
  for (const t of trials) {
    const key = cellKey(t.suite, t.category)
    const cell = cells.get(key) ?? { suite: t.suite, category: t.category, state: 'ok' as CellState, ok: 0, fail: 0, infra: 0, cancelled: 0, trials: [] }
    cell[trialOutcome(t)]++
    cell.trials.push(t)
    cells.set(key, cell)
  }
  for (const c of cells.values()) c.state = cellState(c)
  const suites = [...new Set(trials.map((t) => t.suite))].sort()
  const categories = [...new Set(trials.map((t) => t.category))]
  return { suites, categories, cells }
}

export interface TrialFilter {
  outcome?: Outcome | ''
  category?: string
  suite?: string
}

export function filterTrials(trials: TrialResult[], f: TrialFilter): TrialResult[] {
  return trials.filter(
    (t) => (!f.outcome || trialOutcome(t) === f.outcome) && (!f.category || t.category === f.category) && (!f.suite || t.suite === f.suite),
  )
}

/** Run đã có trial nhưng không trial nào chấm được (toàn lỗi hạ tầng): không có điểm tổng, không phải hạng F. */
export function insufficientData(run: Pick<RunReport, 'status' | 'scores' | 'totals'>): boolean {
  if (run.status === 'queued' || run.status === 'running') return false
  return run.scores?.overall == null && (run.totals?.trials ?? 0) > 0
}

export const INSUFFICIENT_LABEL = 'không đủ dữ liệu'

// ── So sánh hai run ────────────────────────────────────────────────────────────

export const CRITERIA_KEYS = ['success', 'process', 'trigger', 'robustness', 'efficiency'] as const
export type CriterionKey = (typeof CRITERIA_KEYS)[number]

export interface CriterionDiff {
  key: CriterionKey | 'overall'
  a: number | null
  b: number | null
  /** b − a; null khi một bên không có dữ liệu. */
  diff: number | null
}

const round1 = (n: number) => Math.round(n * 10) / 10
const delta = (a: number | null, b: number | null) => (a === null || b === null ? null : round1(b - a))

export function compareScores(a: Scores | null, b: Scores | null): CriterionDiff[] {
  const row = (key: CriterionKey | 'overall', x: number | null | undefined, y: number | null | undefined): CriterionDiff => ({
    key,
    a: x ?? null,
    b: y ?? null,
    diff: delta(x ?? null, y ?? null),
  })
  return [
    row('overall', a?.overall, b?.overall),
    ...CRITERIA_KEYS.map((k) => row(k, a?.criteria[k]?.score, b?.criteria[k]?.score)),
  ]
}

export interface TrialDiff {
  /** suite · loại · promptId · lần lặp: cùng vị trí trong hai run. */
  key: string
  a: TrialResult | null
  b: TrialResult | null
  outcomeA: Outcome | null
  outcomeB: Outcome | null
  /** Hai run có cùng nội dung prompt ở vị trí này không (chỉ so sánh công bằng khi true). */
  samePrompt: boolean
}

const trialKey = (t: TrialResult) => `${t.suite}\u0000${t.promptId}\u0000${t.repeat}`

/** Các trial có kết quả khác nhau giữa run A và B (hoặc chỉ có ở một bên), theo vị trí case/prompt/lần lặp. */
export function diffTrials(a: TrialResult[], b: TrialResult[]): TrialDiff[] {
  const mapA = new Map(a.map((t) => [trialKey(t), t]))
  const mapB = new Map(b.map((t) => [trialKey(t), t]))
  const out: TrialDiff[] = []
  for (const key of new Set([...mapA.keys(), ...mapB.keys()])) {
    const x = mapA.get(key) ?? null
    const y = mapB.get(key) ?? null
    const outcomeA = x ? trialOutcome(x) : null
    const outcomeB = y ? trialOutcome(y) : null
    if (outcomeA === outcomeB) continue
    const ref = (x ?? y)!
    out.push({
      key: `${ref.suite} · ${ref.category} · ${ref.promptId} · #${ref.repeat + 1}`,
      a: x,
      b: y,
      outcomeA,
      outcomeB,
      samePrompt: !!x && !!y && x.prompt === y.prompt,
    })
  }
  return out.sort((p, q) => p.key.localeCompare(q.key))
}
