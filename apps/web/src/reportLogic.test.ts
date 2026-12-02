import { describe, expect, it } from 'vitest'
import type { RunReport, Scores, TrialResult } from './types.ts'
import { buildGrid, cellKey, compareScores, diffTrials, filterTrials, insufficientData, trialOutcome } from './reportLogic.ts'

function trial(over: Partial<TrialResult> = {}): TrialResult {
  return {
    trialId: 't', runId: 'r', suite: 's1', promptId: 'canonical-1', repeat: 0, category: 'canonical', prompt: 'p', expectTrigger: 'must',
    status: 'ok', triggered: true, skillUsed: true, steps: [], process: null, successChecks: [], success: true, efficiency: null,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, costUsd: 0 }, durationMs: 1, turns: 1, toolCalls: 0,
    toolErrors: 0, retries: 0, compactions: 0, finalText: '', parseWarnings: [], ...over,
  } as TrialResult
}
const scores = (overall: number | null, success: number | null): Scores =>
  ({
    criteria: { success: success === null ? null : { score: success, n: 1 }, process: null, trigger: null, robustness: null, efficiency: null },
    overall, grade: null, triggerRate: null, falsePositiveRate: null, successRate: null, consistency: null,
  }) as Scores

describe('trialOutcome', () => {
  it('treats error as infra, not a fail of the skill', () => {
    expect(trialOutcome(trial({ status: 'error', success: false }))).toBe('infra')
    expect(trialOutcome(trial({ status: 'cancelled' }))).toBe('cancelled')
    expect(trialOutcome(trial({ status: 'timeout' }))).toBe('fail')
  })
  it('uses success when present and trigger match otherwise', () => {
    expect(trialOutcome(trial({ success: false }))).toBe('fail')
    expect(trialOutcome(trial({ success: null, expectTrigger: 'must_not', triggered: false }))).toBe('ok')
    expect(trialOutcome(trial({ success: null, expectTrigger: 'must_not', triggered: true }))).toBe('fail')
  })
})

describe('buildGrid', () => {
  it('colors a cell by its trials and marks all-infra cells as nodata', () => {
    const grid = buildGrid([
      trial({ trialId: 'a' }),
      trial({ trialId: 'b', success: false }),
      trial({ trialId: 'c', suite: 's2', status: 'error' }),
      trial({ trialId: 'd', suite: 's3' }),
      trial({ trialId: 'e', suite: 's3', status: 'error' }),
    ])
    expect(grid.suites).toEqual(['s1', 's2', 's3'])
    expect(grid.cells.get(cellKey('s1', 'canonical'))).toMatchObject({ state: 'fail', ok: 1, fail: 1 })
    expect(grid.cells.get(cellKey('s2', 'canonical'))).toMatchObject({ state: 'nodata', infra: 1 })
    expect(grid.cells.get(cellKey('s3', 'canonical'))).toMatchObject({ state: 'ok', ok: 1, infra: 1 })
  })
})

describe('filterTrials', () => {
  const list = [trial({ trialId: 'a' }), trial({ trialId: 'b', success: false }), trial({ trialId: 'c', category: 'irrelevant', status: 'error' })]
  it('filters by outcome, category and suite', () => {
    expect(filterTrials(list, { outcome: 'fail' }).map((t) => t.trialId)).toEqual(['b'])
    expect(filterTrials(list, { outcome: 'infra' }).map((t) => t.trialId)).toEqual(['c'])
    expect(filterTrials(list, { category: 'irrelevant' }).map((t) => t.trialId)).toEqual(['c'])
    expect(filterTrials(list, { suite: 'nope' })).toEqual([])
    expect(filterTrials(list, {})).toHaveLength(3)
  })
})

describe('insufficientData', () => {
  const run = (o: Partial<RunReport>) => ({ status: 'succeeded', scores: scores(null, null), totals: { trials: 3, errors: 3 }, ...o }) as RunReport
  it('is true for a finished run with trials but no overall score', () => {
    expect(insufficientData(run({}))).toBe(true)
    expect(insufficientData(run({ scores: scores(70, 70) }))).toBe(false)
    expect(insufficientData(run({ status: 'running' }))).toBe(false)
    expect(insufficientData(run({ totals: { trials: 0, errors: 0 } as RunReport['totals'] }))).toBe(false)
  })
})

describe('compare', () => {
  it('computes score differences and tolerates missing criteria', () => {
    const d = compareScores(scores(60, 50), scores(75.5, null))
    expect(d[0]).toEqual({ key: 'overall', a: 60, b: 75.5, diff: 15.5 })
    expect(d[1]).toEqual({ key: 'success', a: 50, b: null, diff: null })
  })
  it('lists only trials whose outcome differs and flags changed prompts', () => {
    const a = [trial({ trialId: 'x', promptId: 'p1' }), trial({ trialId: 'y', promptId: 'p2' }), trial({ trialId: 'z', promptId: 'p3' })]
    const b = [trial({ trialId: 'x', promptId: 'p1' }), trial({ trialId: 'y', promptId: 'p2', success: false, prompt: 'khác' }), trial({ trialId: 'w', promptId: 'p4' })]
    const diffs = diffTrials(a, b)
    expect(diffs.map((x) => [x.key.split(' · ')[2], x.outcomeA, x.outcomeB, x.samePrompt])).toEqual([
      ['p2', 'ok', 'fail', false],
      ['p3', 'ok', null, false],
      ['p4', null, 'ok', false],
    ])
  })
})
