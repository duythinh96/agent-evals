import { describe, expect, it } from 'vitest'
import type { RunReport, TrialResult } from '@agent-evals/contracts'
import { EvalRepo } from '../db/evalRepo.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { openDb } from '../db/open.ts'
import { projectPiRecords } from './evalRecords.ts'

const run: RunReport = {
  id: 'run1',
  batchId: 'b',
  skill: 'demo',
  status: 'succeeded',
  config: { skill: 'demo', suites: ['demo-a', 'demo-b'], categories: { canonical: 1 }, repeats: 1, generator: 'seed' },
  env: null,
  scores: null,
  byCategory: {},
  bySuite: {},
  totals: null,
  createdAt: '2026-12-07T00:00:00.000Z',
}

function trial(over: Partial<TrialResult>): TrialResult {
  return {
    trialId: 't',
    runId: 'run1',
    suite: 'demo-a',
    promptId: 'p',
    repeat: 0,
    category: 'canonical',
    prompt: 'làm gì đó',
    expectTrigger: 'must',
    status: 'ok',
    triggered: true,
    skillUsed: true,
    steps: [],
    process: null,
    successChecks: [],
    success: true,
    efficiency: null,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, costUsd: 0.5 },
    durationMs: 1,
    turns: 1,
    toolCalls: 0,
    toolErrors: 0,
    retries: 0,
    compactions: 0,
    finalText: '',
    parseWarnings: [],
    ...over,
  }
}

describe('projectPiRecords', () => {
  it('scores each suite by the share of scored trials that passed', () => {
    const recs = projectPiRecords(run, [
      trial({ trialId: '1', success: true }),
      trial({ trialId: '2', success: false, successChecks: [{ name: 'asks type', ok: false, detail: 'no match' }] }),
    ])
    expect(recs).toHaveLength(1)
    expect(recs[0]).toMatchObject({ case: 'demo-a', source: 'pi', passed: false, score: 0.5, runs: 2 })
    expect(recs[0]!.detail.reasons[0]).toContain('asks type (no match)')
    expect(recs[0]!.detail.costUsd).toBe(1)
  })

  it('treats an all-infrastructure-error suite as no data, not as a failure', () => {
    const recs = projectPiRecords(run, [trial({ suite: 'demo-b', status: 'error', success: null, error: '429' })])
    expect(recs[0]).toMatchObject({ case: 'demo-b', passed: null, score: null })
    expect(recs[0]!.detail.reasons[0]).toContain('lỗi hạ tầng')
  })

  it('notes a missed skill load when the prompt expected a trigger', () => {
    const recs = projectPiRecords(run, [trial({ triggered: false, skillUsed: false })])
    expect(recs[0]!.detail.reasons).toContain('không nạp skill [canonical]')
  })
})

describe('EvalRepo', () => {
  it('replaces only the records of one source and cascades on run delete', () => {
    const db = openDb(':memory:')
    new RunsRepo(db).saveRun(run)
    const repo = new EvalRepo(db)
    const [pi] = projectPiRecords(run, [trial({})])
    repo.replaceRecords('run1', 'pi', [pi!])
    repo.replaceRecords('run1', 'claude-eval', [{ ...pi!, source: 'claude-eval', scoreWithout: 0, delta: 1 }])
    repo.replaceRecords('run1', 'pi', [{ ...pi!, case: 'demo-b' }])
    expect(repo.records('run1').map((r) => `${r.source}:${r.case}`)).toEqual(['claude-eval:demo-a', 'pi:demo-b'])
    new RunsRepo(db).deleteRun('run1')
    expect(repo.records('run1')).toEqual([])
  })

  it('returns the newest summary and fails interrupted ones', () => {
    const db = openDb(':memory:')
    new RunsRepo(db).saveRun(run)
    const repo = new EvalRepo(db)
    repo.saveSummary({ id: 's1', skill: 'demo', runId: 'run1', status: 'succeeded', generator: 'claude', summary: null, warnings: [], createdAt: '2026-12-07T01:00:00.000Z' })
    repo.saveSummary({ id: 's2', skill: 'demo', runId: 'run1', status: 'running', generator: 'claude', summary: null, warnings: [], createdAt: '2026-12-07T02:00:00.000Z' })
    expect(repo.latestSummaryForRun('run1')?.id).toBe('s2')
    expect(repo.latestSummaryForSkill('demo')?.id).toBe('s1')
    expect(repo.failInterruptedSummaries()).toBe(1)
    expect(repo.getSummary('s2')?.status).toBe('failed')
  })
})
