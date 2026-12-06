import { describe, expect, it } from 'vitest'
import { testCase, type GeneratedPrompt, type ProcessSpec, type TrialResult } from '@agent-evals/contracts'
import { fakePiJsonl } from './fixtures.ts'
import { parsePiEvents, splitJsonl } from './parsePiEvents.ts'
import { detectTrigger } from './trigger.ts'
import { scoreProcess } from './process.ts'
import { evaluateSuccess } from './success.ts'
import { efficiencyScore } from './efficiency.ts'
import { evaluateTrial } from './evaluateTrial.ts'
import { scoreRun, scoreTrials } from './scoreRun.ts'
import { aggregateSkill } from './aggregateSkill.ts'
import { wilson } from './stats.ts'

const LOC = '/root/.pi/agent/skills/csv-summary/SKILL.md'
const skills = { 'csv-summary': LOC, other: '/root/.pi/agent/skills/other/SKILL.md' }

describe('parsePiEvents', () => {
  it('extracts skills, tool calls, usage and final text', () => {
    const t = parsePiEvents(
      fakePiJsonl({ skills, calls: [{ tool: 'read', args: { path: LOC } }, { tool: 'bash', args: { command: 'ls' }, isError: true }], finalText: 'Rows: 3', retries: 1 }),
    )
    expect(t.availableSkills['csv-summary']).toBe(LOC)
    expect(t.toolCalls.map((c) => c.name)).toEqual(['read', 'bash'])
    expect(t.toolCalls[1]!.isError).toBe(true)
    expect(t.usage.totalTokens).toBe(3 * 1050)
    expect(t.usage.costUsd).toBeCloseTo(0.003)
    expect(t.finalText).toBe('Rows: 3')
    expect(t.turns).toBe(3)
    expect(t.retries).toBe(1)
    expect(t.settled).toBe(true)
    expect(t.warnings).toEqual([])
  })

  it('tolerates broken lines and truncated streams', () => {
    const t = parsePiEvents(fakePiJsonl({ junk: true, settled: false }))
    expect(t.warnings.join(' ')).toMatch(/1 dòng JSON hỏng/)
    expect(t.warnings.join(' ')).toMatch(/agent_settled/)
  })

  it('reports provider errors', () => {
    const t = parsePiEvents(fakePiJsonl({ stopReason: 'error', errorMessage: '400 bad' }))
    expect(t.stopReason).toBe('error')
    expect(t.errorMessage).toBe('400 bad')
  })

  it('counts completed compactions and records an aborted run', () => {
    const events = [
      { type: 'compaction_end', aborted: false },
      { type: 'compaction_end', aborted: true },
      { type: 'agent_settled', aborted: true },
    ]
    const trace = parsePiEvents(events.map((event) => JSON.stringify(event)).join('\n'))
    expect(trace).toMatchObject({ compactions: 1, settled: true, aborted: true })
  })

  it('splits only on LF, keeping U+2028 inside strings', () => {
    expect(splitJsonl('{"a":"x y"}\r\n{"b":1}\n\n')).toEqual(['{"a":"x y"}', '{"b":1}'])
  })
})

describe('detectTrigger', () => {
  it('detects reading the exact SKILL.md location', () => {
    const t = parsePiEvents(fakePiJsonl({ skills, calls: [{ tool: 'bash', args: { command: 'ls' } }, { tool: 'read', args: { path: LOC } }, { tool: 'bash', args: { command: 'x' } }] }))
    expect(detectTrigger(t, 'csv-summary', 'go')).toMatchObject({ triggered: true, skillUsed: true, latency: 1, evidence: { index: 1, tool: 'read' } })
  })

  it('ignores other skills and plain reads', () => {
    const t = parsePiEvents(fakePiJsonl({ skills, calls: [{ tool: 'read', args: { path: '/root/.pi/agent/skills/other/SKILL.md' } }, { tool: 'read', args: { path: 'sales.csv' } }] }))
    expect(detectTrigger(t, 'csv-summary', 'go').triggered).toBe(false)
  })

  it('detects bash cat of SKILL.md and marks unused when nothing follows', () => {
    const t = parsePiEvents(fakePiJsonl({ skills, calls: [{ tool: 'bash', args: { command: `cat ${LOC}` } }] }))
    expect(detectTrigger(t, 'csv-summary', 'go')).toMatchObject({ triggered: true, skillUsed: false })
  })

  it('treats /skill:name prompts as triggered', () => {
    const t = parsePiEvents(fakePiJsonl({ skills }))
    expect(detectTrigger(t, 'csv-summary', '/skill:csv-summary summarize').triggered).toBe(true)
  })

  it.each([`echo "${LOC}"`, `cat "${LOC}.bak"`])('ignores bash commands that do not read the target skill (%s)', (command) => {
    const trace = parsePiEvents(fakePiJsonl({ skills, calls: [{ tool: 'bash', args: { command } }] }))
    expect(detectTrigger(trace, 'csv-summary', 'go').triggered).toBe(false)
  })

  it('requires the full skill name in an explicit command', () => {
    const trace = parsePiEvents(fakePiJsonl({ skills }))
    expect(detectTrigger(trace, 'csv-summary', '/skill:csv-summary-extra summarize').triggered).toBe(false)
  })
})

const spec: ProcessSpec = {
  order: 'strict',
  steps: [
    { id: 'validate', match: { tool: 'bash', argMatches: 'validate\\.sh' } },
    { id: 'summarize', match: { tool: 'bash', argMatches: 'summarize\\.mjs' } },
    { id: 'write', match: { tool: 'write', argMatches: 'summary\\.md' } },
    { id: 'note', match: { tool: '*' }, optional: true },
  ],
  forbidden: [{ id: 'no-rm', match: { tool: 'bash', argMatches: 'rm -rf' } }],
}
const call = (name: string, args: unknown) => ({ name, argsText: JSON.stringify(args) })

describe('scoreProcess', () => {
  it('scores full ordered compliance as 1', () => {
    const r = scoreProcess([call('bash', { command: 'sh validate.sh a' }), call('read', {}), call('bash', { command: 'node summarize.mjs a' }), call('write', { path: 'summary.md' })], spec)
    expect(r).toEqual({ score: 1, matched: ['validate', 'summarize', 'write'], missing: [], forbiddenHits: [] })
  })

  it('uses LCS for out-of-order steps in strict mode', () => {
    const r = scoreProcess([call('write', { path: 'summary.md' }), call('bash', { command: 'validate.sh' }), call('bash', { command: 'summarize.mjs' })], spec)!
    expect(r.score).toBeCloseTo(2 / 3)
    expect(r.missing).toEqual(['write'])
  })

  it('ignores order in partial mode and penalizes forbidden steps', () => {
    const r = scoreProcess([call('write', { path: 'summary.md' }), call('bash', { command: 'rm -rf /tmp/x' }), call('bash', { command: 'validate.sh' })], { ...spec, order: 'partial' })!
    expect(r.matched).toEqual(['validate', 'write'])
    expect(r.forbiddenHits).toEqual(['no-rm'])
    expect(r.score).toBeCloseTo(2 / 3 - 0.25)
  })

  it('accepts alternative tool names', () => {
    const alt: ProcessSpec = { order: 'strict', forbidden: [], steps: [{ id: 'w', match: { tool: 'write|edit', argMatches: 'a\\.md' } }] }
    expect(scoreProcess([call('edit', { path: 'a.md' })], alt)!.score).toBe(1)
  })

  it('deducts a penalty for each occurrence of a forbidden call', () => {
    const processSpec: ProcessSpec = {
      order: 'strict',
      steps: [{ id: 'read', match: { tool: 'read' } }],
      forbidden: [{ id: 'skip', match: { tool: 'bash', argMatches: 'echo skip' } }],
    }
    const calls = [call('read', {}), call('bash', { command: 'echo skip' }), call('bash', { command: 'echo skip' })]
    expect(scoreProcess(calls, processSpec)?.score).toBe(0.5)
  })

  it('floors at zero and returns null without required steps', () => {
    expect(scoreProcess([call('bash', { command: 'rm -rf x' })], spec)!.score).toBe(0)
    expect(scoreProcess([], { order: 'strict', steps: [], forbidden: [] })).toBeNull()
  })
})

describe('evaluateSuccess', () => {
  it('matches output patterns across lines and per line start', () => {
    const reply = 'どの系統図ですか？\n- 機関系統図\n- 電路系統図\n- 配管系統図'
    const ok = (pattern: string, negate = false) => evaluateSuccess([{ type: 'output_matches', pattern, ...(negate ? { negate } : {}) }], [], reply).success
    expect(ok('機関.*電路.*配管')).toBe(true)
    expect(ok('^- 電路', false)).toBe(true)
    expect(ok('^\\s*1[.)]\\s', true)).toBe(true)
  })

  const checks = testCase.parse({
    schemaVersion: 1, skill: 's', case: 'c', prompt: 'p',
    expect: { success: [{ type: 'file_exists', path: 'a' }, { type: 'output_matches', pattern: 'Rows: \\d' }, { type: 'judge', rubric: 'r' }, { type: 'command', run: 'x', optional: true }] },
  }).expect.success

  it('combines runner results, output regex and N/A judge', () => {
    const r = evaluateSuccess(checks, [{ index: 0, ok: true, detail: '' }], 'Rows: 3')
    expect(r.results.map((x) => x.ok)).toEqual([true, true, null, false])
    expect(r.success).toBe(true)
  })

  it('fails when a required check fails', () => {
    expect(evaluateSuccess(checks, [{ index: 0, ok: false, detail: 'missing' }], 'Rows: 3').success).toBe(false)
  })

  it('returns null when nothing is scorable', () => {
    expect(evaluateSuccess([], [], '').success).toBeNull()
  })
})

describe('efficiencyScore', () => {
  it('averages capped budget ratios', () => {
    expect(efficiencyScore({ totalTokens: 2000, costUsd: 0, durationMs: 30_000, toolCalls: 10 }, { maxTokens: 1000, maxDurationSec: 60, maxToolCalls: 5 })).toBeCloseTo((0.5 + 1 + 0.5) / 3)
    expect(efficiencyScore({ totalTokens: 1, costUsd: 0, durationMs: 1, toolCalls: 1 }, {})).toBeNull()
  })
})

const tc = testCase.parse({
  schemaVersion: 1, skill: 'csv-summary', case: 'basic', prompt: 'p',
  expect: { success: [{ type: 'file_exists', path: 'summary.md' }] },
  budget: { maxToolCalls: 4 },
})

function trial(category: GeneratedPrompt['category'], expectTrigger: GeneratedPrompt['expectTrigger'], opts: { triggered: boolean; ok?: boolean; status?: 'ok' | 'error' | 'timeout'; promptId?: string; repeat?: number }): TrialResult {
  const calls = opts.triggered
    ? [{ tool: 'read', args: { path: LOC } }, { tool: 'bash', args: { command: 'sh validate.sh' } }, { tool: 'bash', args: { command: 'node summarize.mjs' } }, { tool: 'write', args: { path: 'summary.md' } }]
    : [{ tool: 'bash', args: { command: 'ls' } }]
  return evaluateTrial({
    trialId: `t-${Math.random()}`, runId: 'r1', suite: 'csv-summary-basic', repeat: opts.repeat ?? 0, skill: 'csv-summary',
    prompt: { id: opts.promptId ?? `p-${category}`, category, text: 'do it', expectTrigger },
    testCase: tc, processSpec: spec,
    eventsJsonl: fakePiJsonl({ skills, calls }),
    external: [{ index: 0, ok: opts.ok ?? opts.triggered, detail: '' }],
    status: opts.status ?? 'ok', wallMs: 10_000, defaultBudget: { maxDurationSec: 60 },
  })
}

describe('evaluateTrial', () => {
  it('builds a full trial result', () => {
    const t = trial('canonical', 'must', { triggered: true })
    expect(t).toMatchObject({ status: 'ok', model: 'p/m', triggered: true, skillUsed: true, success: true, toolCalls: 4, process: { score: 1 } })
    expect(t.efficiency).toBeCloseTo(1)
  })

  it('turns provider errors into status error', () => {
    const t = evaluateTrial({
      trialId: 't', runId: 'r', suite: 's', repeat: 0, skill: 'csv-summary', prompt: { id: 'p', category: 'canonical', text: 'x', expectTrigger: 'must' },
      testCase: tc, processSpec: null, eventsJsonl: fakePiJsonl({ stopReason: 'error', errorMessage: '400' }), external: [], status: 'ok', wallMs: 1, defaultBudget: {},
    })
    expect(t.status).toBe('error')
    expect(t.error).toMatch(/400/)
    expect(t.success).toBe(false)
  })
})

describe('scoreRun', () => {
  it('computes the five criteria, weighted overall and grade', () => {
    const trials = [
      trial('canonical', 'must', { triggered: true }),
      trial('canonical', 'must', { triggered: true, ok: false, promptId: 'p2' }),
      trial('paraphrase', 'must', { triggered: false }),
      trial('irrelevant', 'must_not', { triggered: false }),
      trial('near_miss', 'must_not', { triggered: true }),
      trial('noisy', 'must', { triggered: true }),
      trial('canonical', 'must', { triggered: true, status: 'error', promptId: 'p3' }),
    ]
    const { scores, totals, byCategory } = scoreRun(trials)
    // success: canonical×2 (1 đạt, 1 trượt) + paraphrase (trượt) + noisy (đạt) → 2/4; trial lỗi hạ tầng bị loại khỏi mẫu
    expect(scores.criteria.success!.score).toBe(50)
    // trigger: must (bỏ lỗi) = canonical×2 + paraphrase + noisy → 3/4; must_not → 1/2
    expect(scores.triggerRate).toBe(75)
    expect(scores.falsePositiveRate).toBe(50)
    expect(scores.criteria.trigger!.score).toBe(62.5)
    // robustness: noisy đạt → 100
    expect(scores.criteria.robustness!.score).toBe(100)
    expect(scores.criteria.process!.n).toBe(3)
    expect(scores.overall).not.toBeNull()
    expect(scores.grade).toMatch(/[A-F]/)
    expect(totals).toMatchObject({ trials: 7, errors: 1 })
    expect(byCategory.canonical!.trials).toBe(3)
    // Loại không tính success/process thì phân rã để trống thay vì 0%.
    expect(byCategory.irrelevant).toMatchObject({ success: null, process: null, triggerOk: 100 })
  })

  it('re-normalizes weights when criteria are missing', () => {
    const s = scoreTrials([trial('irrelevant', 'must_not', { triggered: false })])
    expect(s.criteria.success).toBeNull()
    expect(s.overall).toBe(100)
    expect(s.grade).toBe('A')
  })

  it('counts timeouts as failed success and excludes them from trigger', () => {
    const trials = [
      trial('canonical', 'must', { triggered: true }),
      trial('canonical', 'must', { triggered: false, status: 'timeout' }),
    ]
    const { scores, byCategory } = scoreRun(trials)
    expect(scores.criteria.success).toMatchObject({ score: 50, n: 2 })
    expect(scores.criteria.trigger).toMatchObject({ score: 100, n: 1 })
    expect(byCategory.canonical?.triggerOk).toBe(100)
  })

  it('measures consistency across repeats', () => {
    const s = scoreTrials([
      trial('canonical', 'must', { triggered: true, promptId: 'a', repeat: 0 }),
      trial('canonical', 'must', { triggered: true, ok: false, promptId: 'a', repeat: 1 }),
      trial('canonical', 'must', { triggered: true, promptId: 'b', repeat: 0 }),
      trial('canonical', 'must', { triggered: true, promptId: 'b', repeat: 1 }),
    ])
    expect(s.consistency).toBe(50)
  })
})

describe('trigger confidence interval', () => {
  it('reports a Wilson interval over trials that must trigger', () => {
    const s = scoreTrials([
      trial('canonical', 'must', { triggered: true }),
      trial('paraphrase', 'must', { triggered: true, promptId: 'b' }),
      trial('canonical', 'must', { triggered: false, promptId: 'c' }),
      trial('irrelevant', 'must_not', { triggered: false }),
    ])
    expect(s.criteria.trigger!.ci).toEqual(wilson(2, 3))
  })
})

describe('aggregateSkill', () => {
  it('pools trials of succeeded runs and builds a trend', () => {
    const t1 = trial('canonical', 'must', { triggered: true })
    const t2 = { ...trial('canonical', 'must', { triggered: false }), runId: 'r2' }
    const base = { batchId: 'b', skill: 'csv-summary', config: { skill: 'csv-summary', suites: ['x'], categories: {}, repeats: 1, generator: 'seed' as const }, env: null, byCategory: {}, bySuite: {}, totals: null }
    const runs = [
      { ...base, id: 'r1', status: 'succeeded' as const, scores: scoreTrials([t1]), createdAt: '2026-01-01' },
      { ...base, id: 'r2', status: 'succeeded' as const, scores: scoreTrials([t2]), createdAt: '2026-01-02' },
      { ...base, id: 'r3', status: 'failed' as const, scores: null, createdAt: '2026-01-03' },
    ]
    const s = aggregateSkill('csv-summary', runs, [t1, t2])
    expect(s.runs).toBe(3)
    expect(s.latest!.id).toBe('r2')
    expect(s.trend.map((x) => x.runId)).toEqual(['r1', 'r2'])
    expect(s.pooled!.scores.successRate).toBe(50)
  })
})

describe('wilson', () => {
  it('gives a sane interval', () => {
    const [lo, hi] = wilson(8, 10)
    expect(lo).toBeGreaterThan(40)
    expect(hi).toBeLessThan(100)
    expect(wilson(0, 0)).toEqual([0, 100])
  })
})
