import { describe, expect, it } from 'vitest'
import { cpSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RunReport, SkillSummaryPayload, TrialResult } from '@agent-evals/contracts'
import { createApp } from '../app.ts'
import { EvalRepo } from '../db/evalRepo.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { createTestContext, fakeAgent } from '../testing.ts'
import { pickFailingTrials } from './summaryBuilder.ts'
import { finalizeRun, generateSummary, startPostRun, verifyQuotes } from './summaryGenerator.ts'

const EX = new URL('../../../../packages/contracts/examples/', import.meta.url).pathname

const good: SkillSummaryPayload = {
  verdict: 'acceptable',
  headline: 'Skill dùng được nhưng còn lỗi ở bước validate.',
  scoreExplanation: 'Điểm 72 (C) vì Process thấp.',
  strengths: [{ text: 'Luôn nạp skill đúng lúc', evidence: ['trigger 100%'] }],
  weaknesses: [{ text: 'Bỏ qua validate.sh', evidence: ['csv-summary-basic'] }],
  gaps: [],
  lowScoreAnalysis: [{ criterion: 'process', cause: 'Agent không chạy validate', evidence: [], skillMdQuote: 'Run validate.sh', suggestedRewrite: 'Luôn chạy validate.sh trước.', confidence: 'medium' }],
  sourceNotes: [],
}

const baseRun: RunReport = {
  id: 'run1',
  batchId: 'b',
  skill: 'csv-summary',
  status: 'succeeded',
  config: { skill: 'csv-summary', suites: ['csv-summary-basic'], categories: { canonical: 1 }, repeats: 1, generator: 'seed' },
  env: null,
  scores: null,
  byCategory: {},
  bySuite: {},
  totals: null,
  createdAt: '2026-12-07T00:00:00.000Z',
}

function trial(over: Partial<TrialResult>): TrialResult {
  return {
    trialId: 't1',
    runId: 'run1',
    suite: 'csv-summary-basic',
    promptId: 'p',
    repeat: 0,
    category: 'canonical',
    prompt: 'summarize sales.csv',
    expectTrigger: 'must',
    status: 'ok',
    triggered: true,
    skillUsed: true,
    steps: [{ index: 0, tool: 'read', argsSummary: 'SKILL.md' }],
    process: null,
    successChecks: [],
    success: false,
    efficiency: null,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, costUsd: 0 },
    durationMs: 1,
    turns: 1,
    toolCalls: 1,
    toolErrors: 0,
    retries: 0,
    compactions: 0,
    finalText: 'Done',
    parseWarnings: [],
    ...over,
  }
}

function setup(agent = fakeAgent('claude', () => ({ structured: good })), trials: TrialResult[] = [trial({})], run: RunReport = baseRun) {
  const ctx = createTestContext({ agents: { claude: agent } })
  cpSync(join(EX, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
  const repo = new RunsRepo(ctx.db)
  repo.saveRun(run)
  for (const t of trials) repo.saveTrial(run.id, run.skill, t)
  return { ctx, run: run, workDir: join(ctx.root, 'work') }
}

describe('verifyQuotes', () => {
  it('keeps quotes found in SKILL.md (ignoring whitespace) and drops invented ones', () => {
    const md = 'Step 1:\n  Run   validate.sh first.\n'
    const input: SkillSummaryPayload = {
      ...good,
      lowScoreAnalysis: [
        { criterion: 'a', cause: 'x', evidence: [], skillMdQuote: 'Run validate.sh first.', confidence: 'high' },
        { criterion: 'b', cause: 'y', evidence: [], skillMdQuote: 'Never skip the cleanup step', confidence: 'high' },
      ],
    }
    const { summary, warnings } = verifyQuotes(input, md)
    expect(summary.lowScoreAnalysis[0]).toMatchObject({ skillMdQuote: 'Run validate.sh first.', confidence: 'high' })
    expect(summary.lowScoreAnalysis[1]!.skillMdQuote).toBeUndefined()
    expect(summary.lowScoreAnalysis[1]!.confidence).toBe('low')
    expect(warnings).toHaveLength(1)
  })
})

describe('pickFailingTrials', () => {
  it('skips infrastructure errors and caps trials per suite', () => {
    const many = Array.from({ length: 9 }, (_, i) => trial({ trialId: `f${i}`, success: false }))
    const picked = pickFailingTrials([...many, trial({ trialId: 'e', status: 'error', success: null, error: '429' }), trial({ trialId: 'ok', success: true })])
    expect(picked).toHaveLength(4)
    expect(picked.every((p) => p.suite === 'csv-summary-basic')).toBe(true)
  })

  it('flags a wrong trigger and a missing process step even when success passed', () => {
    const picked = pickFailingTrials([
      trial({ trialId: 'a', success: true, expectTrigger: 'must_not', triggered: true }),
      trial({ trialId: 'b', success: true, process: { score: 0.5, matched: [], missing: ['validate'], forbiddenHits: [] } }),
    ])
    expect(picked).toHaveLength(2)
  })
})

describe('generateSummary', () => {
  it('gives the agent a read-only workspace with INPUT.json and the skill, and saves a valid summary', async () => {
    const seen: { input?: { failingTrials: unknown[]; sources: { claudeEval: { error: string | null } } }; mode?: string; hasSkill?: boolean; schema?: boolean } = {}
    const agent = fakeAgent('claude', (o) => {
      seen.input = JSON.parse(readFileSync(join(o.cwd, 'INPUT.json'), 'utf8'))
      seen.hasSkill = existsSync(join(o.cwd, 'skill', 'SKILL.md'))
      seen.mode = o.mode
      seen.schema = !!o.outputSchema
      return { structured: good }
    })
    const { ctx, workDir } = setup(agent)
    const rec = await generateSummary(ctx, { runId: 'run1', cli: 'claude', workDir, claudeEvalError: 'boom' })
    expect(rec.status).toBe('succeeded')
    expect(rec.summary?.headline).toContain('validate')
    expect(seen).toMatchObject({ mode: 'read', hasSkill: true, schema: true })
    expect(seen.input?.failingTrials).toHaveLength(1)
    expect(seen.input?.sources.claudeEval.error).toBe('boom')
    expect(new EvalRepo(ctx.db).latestSummaryForRun('run1')?.id).toBe(rec.id)
  })

  it('skips the agent and reports insufficient data when every trial is an infrastructure error', async () => {
    let calls = 0
    const agent = fakeAgent('claude', () => {
      calls++
      return { structured: good }
    })
    const { ctx, workDir } = setup(agent, [trial({ status: 'error', success: null, error: '429' })])
    const rec = await generateSummary(ctx, { runId: 'run1', cli: 'claude', workDir })
    expect(calls).toBe(0)
    expect(rec).toMatchObject({ status: 'succeeded', generator: null })
    expect(rec.summary?.verdict).toBe('insufficient_data')
  })

  it('retries once with the validation errors, then succeeds', async () => {
    const prompts: string[] = []
    const agent = fakeAgent('claude', (o, call) => {
      prompts.push(o.prompt)
      return call === 0 ? { structured: { verdict: 'great' } } : { structured: good }
    })
    const { ctx, workDir } = setup(agent)
    const rec = await generateSummary(ctx, { runId: 'run1', cli: 'claude', workDir })
    expect(rec.status).toBe('succeeded')
    expect(prompts[1]).toContain('previous answer was rejected')
    expect(prompts[1]).toContain('verdict')
  })

  it('stores a failed record, with the reason, after two invalid answers', async () => {
    const agent = fakeAgent('claude', () => ({ structured: { nope: true } }))
    const { ctx, workDir } = setup(agent)
    const rec = await generateSummary(ctx, { runId: 'run1', cli: 'claude', workDir })
    expect(rec.status).toBe('failed')
    expect(rec.error).toMatch(/không hợp lệ/)
    expect(new EvalRepo(ctx.db).getSummary(rec.id)?.status).toBe('failed')
  })

  it('drops a quote that is not in SKILL.md and says so in the warnings', async () => {
    const invented: SkillSummaryPayload = { ...good, lowScoreAnalysis: [{ ...good.lowScoreAnalysis[0]!, skillMdQuote: 'This sentence does not exist anywhere' }] }
    const { ctx, workDir } = setup(fakeAgent('claude', () => ({ structured: invented })))
    const rec = await generateSummary(ctx, { runId: 'run1', cli: 'claude', workDir })
    expect(rec.summary?.lowScoreAnalysis[0]?.skillMdQuote).toBeUndefined()
    expect(rec.warnings[0]).toMatch(/không khớp SKILL\.md/)
  })
})

describe('finalizeRun and startPostRun', () => {
  it('still writes the summary when Claude eval fails and notes the missing source', async () => {
    let input: { sources: { claudeEval: { enabled: boolean; hasRecords: boolean; error: string | null } } } | undefined
    const agent = fakeAgent('claude', (o) => {
      input = JSON.parse(readFileSync(join(o.cwd, 'INPUT.json'), 'utf8'))
      return { structured: good }
    })
    const { ctx } = setup(agent, [trial({})], { ...baseRun, config: { ...baseRun.config, claudeEval: { enabled: true, runs: 1, maxCostUsd: 1 } } })
    ctx.claudeEval = { supported: async () => false, run: async () => ({ code: 0, stderr: '', timedOut: false, aborted: false }) }
    const job = startPostRun(ctx, 'run1')!
    const done = await ctx.jobs.wait(job.id)
    expect(done.status).toBe('succeeded')
    expect(input?.sources.claudeEval).toMatchObject({ enabled: true, hasRecords: false })
    expect(input?.sources.claudeEval.error).toMatch(/plugin eval/)
    expect(new EvalRepo(ctx.db).records('run1').map((r) => r.source)).toEqual(['pi'])
  })

  it('does nothing when both the summary and Claude eval are off', () => {
    const { ctx } = setup(undefined, [trial({})], { ...baseRun, config: { ...baseRun.config, summaryCli: 'off' } })
    expect(startPostRun(ctx, 'run1')).toBeNull()
  })

  it('marks the job failed when the summary cannot be produced', async () => {
    const { ctx } = setup(fakeAgent('claude', () => ({ structured: {} })))
    const job = ctx.jobs.start('summary', 's', (j) => finalizeRun(ctx, j, 'run1', { cli: 'claude', claudeEval: false }))
    const done = await ctx.jobs.wait(job.id)
    expect(done.status).toBe('failed')
  })
})

describe('summary routes', () => {
  it('returns null summary before one exists, then regenerates on demand', async () => {
    const { ctx } = setup()
    const app = createApp(ctx)
    const before = await (await app.request('/api/reports/csv-summary/summary')).json()
    expect(before.summary).toBeNull()
    expect(before.run.id).toBe('run1')

    const res = await app.request('/api/reports/csv-summary/summary', { method: 'POST', body: JSON.stringify({ cli: 'claude' }), headers: { 'content-type': 'application/json' } })
    expect(res.status).toBe(202)
    const { job } = await res.json()
    await ctx.jobs.wait(job.id)
    const after = await (await app.request('/api/reports/csv-summary/summary')).json()
    expect(after.summary.status).toBe('succeeded')
    expect(after.summary.summary.verdict).toBe('acceptable')
    expect(after.records.map((r: { source: string }) => r.source)).toEqual(['pi'])
  })

  it('refuses to summarize a run that is still running and 404s on unknown skill/run', async () => {
    const { ctx } = setup(undefined, [trial({})], { ...baseRun, status: 'running' })
    const app = createApp(ctx)
    const post = (path: string, body: unknown) => app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
    expect((await post('/api/reports/csv-summary/summary', { runId: 'run1' })).status).toBe(409)
    expect((await app.request('/api/reports/nope/summary')).status).toBe(404)
    expect((await app.request('/api/reports/csv-summary/summary?runId=missing')).status).toBe(404)
  })

  it('starts Claude eval for a finished run and exposes records', async () => {
    const { ctx } = setup()
    ctx.claudeEval = {
      supported: async () => true,
      run: async (o) => {
        const fixture = readFileSync(new URL('./fixtures/claude-eval-result.json', import.meta.url), 'utf8')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(o.jsonFile, fixture)
        return { code: 0, stderr: '', timedOut: false, aborted: false }
      },
    }
    const app = createApp(ctx)
    // Suite cần có thật để export; dùng suite mẫu có workspace sẽ bị bỏ, nên tạo suite không workspace.
    const { mkdirSync, writeFileSync } = await import('node:fs')
    const dir = join(ctx.paths.testsuitesDir, 'csv-summary-basic')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'index.json'), JSON.stringify({ schemaVersion: 1, skill: 'csv-summary', case: 'basic', prompt: 'Summarize', expect: { success: [{ type: 'output_matches', name: 'q', pattern: '.' }] } }))
    const res = await app.request('/api/runs/run1/claude-eval', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })
    expect(res.status).toBe(202)
    const { job } = await res.json()
    const done = await ctx.jobs.wait(job.id)
    expect(done.status).toBe('succeeded')
    const records = await (await app.request('/api/runs/run1/records')).json()
    expect(records.map((r: { source: string; case: string }) => `${r.source}:${r.case}`)).toEqual(['claude-eval:ambiguous-subject', 'pi:csv-summary-basic'])
    expect(new RunsRepo(ctx.db).getRun('run1')?.config.claudeEval?.enabled).toBe(true)
  })
})
