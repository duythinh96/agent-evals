import { describe, expect, it } from 'vitest'
import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TrialRun, TrialSpec } from '@agent-evals/runner'
import { fakePiJsonl } from '../../../../packages/evaluator/src/fixtures.ts'
import { createApp } from '../app.ts'
import { createTestContext, fakeAgent } from '../testing.ts'
import { pool } from './runOrchestrator.ts'

const EX = new URL('../../../../packages/contracts/examples/', import.meta.url).pathname
const LOC = '/root/.pi/agent/skills/csv-summary/SKILL.md'
const okDocker = async (args: string[]) => ({ code: 0, signal: null, stdout: args[0] === 'version' ? '29' : '', stderr: '', timedOut: false, aborted: false })

/** Trial giả: prompt "phải gọi" thì đọc SKILL.md và làm đủ bước; prompt khác thì không. */
function fakeRunTrial(opts: { delayMs?: number; onStart?: (s: TrialSpec) => void } = {}) {
  let running = 0
  let maxRunning = 0
  const fn = async (_d: unknown, s: TrialSpec): Promise<TrialRun> => {
    running++
    maxRunning = Math.max(maxRunning, running)
    opts.onStart?.(s)
    await new Promise((r) => setTimeout(r, opts.delayMs ?? 5))
    running--
    const uses = s.prompt.expectTrigger !== 'must_not'
    const calls = uses
      ? [{ tool: 'read', args: { path: LOC } }, { tool: 'bash', args: { command: 'sh validate.sh sales.csv' } }, { tool: 'bash', args: { command: 'node summarize.mjs sales.csv' } }, { tool: 'write', args: { path: 'summary.md' } }]
      : [{ tool: 'bash', args: { command: 'date' } }]
    mkdirSync(s.outDir, { recursive: true })
    const eventsPath = join(s.outDir, 'events.jsonl')
    writeFileSync(eventsPath, fakePiJsonl({ skills: { 'csv-summary': LOC }, calls, finalText: 'Rows: 3' }))
    if (s.signal?.aborted) return { status: 'cancelled', exitCode: null, wallMs: 1, eventsPath, stderrPath: '', checks: [] }
    return { status: 'ok', exitCode: 0, wallMs: 1000, eventsPath, stderrPath: '', checks: [{ index: 0, ok: uses, detail: '' }, { index: 1, ok: uses, detail: '' }] }
  }
  return { fn, max: () => maxRunning }
}

function setup(runTrial = fakeRunTrial().fn) {
  const ctx = createTestContext({
    dockerExec: okDocker,
    runTrial,
    agents: {
      claude: fakeAgent('claude', () => ({
        structured: { prompts: [{ category: 'paraphrase', text: 'Give me an overview of sales.csv' }, { category: 'irrelevant', text: 'Write a haiku' }] },
      })),
    },
  })
  cpSync(join(EX, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
  cpSync(join(EX, 'testsuites/csv-summary-basic'), join(ctx.paths.testsuitesDir, 'csv-summary-basic'), { recursive: true })
  return { ctx, app: createApp(ctx) }
}
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

describe('pool', () => {
  it('limits concurrency and stops taking work after abort', async () => {
    const ac = new AbortController()
    let active = 0
    let max = 0
    const seen: number[] = []
    await pool([1, 2, 3, 4, 5, 6], 2, ac.signal, async (n) => {
      active++
      max = Math.max(max, active)
      seen.push(n)
      if (n === 3) ac.abort()
      await new Promise((r) => setTimeout(r, 2))
      active--
    })
    expect(max).toBe(2)
    expect(seen.length).toBeLessThan(6)
  })
})

describe('run orchestration', () => {
  it('generates prompts, runs trials, scores and stores the run', async () => {
    const { ctx, app } = setup()
    const res = await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: { paraphrase: 1, irrelevant: 1 }, repeats: 2, generator: 'claude' }))
    expect(res.status).toBe(202)
    const { job, runs } = await res.json()
    expect(runs).toHaveLength(1)
    const done = await ctx.jobs.wait(job.id)
    expect(done.status).toBe('succeeded')
    const detail = await (await app.request(`/api/runs/${runs[0].id}`)).json()
    expect(detail.run.status).toBe('succeeded')
    expect(detail.run.env).toMatchObject({ piVersion: '1.6.1', stepsSource: 'parsed' })
    expect(detail.trials).toHaveLength(4)
    expect(detail.promptSets[0].prompts.map((p: { id: string }) => p.id)).toEqual(['paraphrase-1', 'irrelevant-1'])
    const s = detail.run.scores
    expect(s.triggerRate).toBe(100)
    expect(s.falsePositiveRate).toBe(0)
    expect(s.criteria.success.score).toBe(100)
    expect(s.criteria.process.score).toBe(100)
    expect(s.consistency).toBe(100)
    expect(s.grade).toBe('A')
    expect(ctx.activeRuns.size).toBe(0)
    const trial = await (await app.request(`/api/runs/${runs[0].id}/trials/${detail.trials[0].trialId}`)).json()
    expect(trial.triggered).toBe(true)
    expect((await app.request(`/api/runs/${runs[0].id}/trials/${detail.trials[0].trialId}/log`)).status).toBe(200)
  })

  it('respects concurrency', async () => {
    const t = fakeRunTrial({ delayMs: 20 })
    const { ctx, app } = setup(t.fn)
    const { job } = await (await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: { paraphrase: 1, irrelevant: 1 }, repeats: 3, generator: 'claude', concurrency: 2 }))).json()
    await ctx.jobs.wait(job.id)
    expect(t.max()).toBe(2)
  })

  it('fails clearly when the image is missing and validates input', async () => {
    const ctx = createTestContext({ dockerExec: async (a) => ({ code: a[0] === 'image' ? 1 : 0, signal: null, stdout: '', stderr: '', timedOut: false, aborted: false }) })
    cpSync(join(EX, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
    cpSync(join(EX, 'testsuites/csv-summary-basic'), join(ctx.paths.testsuitesDir, 'csv-summary-basic'), { recursive: true })
    const app = createApp(ctx)
    expect((await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: {}, generator: 'seed' }))).status).toBe(400)
    expect((await app.request('/api/runs', post({ suites: ['nope'], categories: { canonical: 1 }, generator: 'seed' }))).status).toBe(404)
    const { job, runs } = await (await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: { canonical: 1 }, generator: 'seed' }))).json()
    expect((await ctx.jobs.wait(job.id)).status).toBe('failed')
    const run = (await (await app.request(`/api/runs/${runs[0].id}`)).json()).run
    expect(run).toMatchObject({ status: 'failed', error: expect.stringContaining('Build image') })
  })

  it('cancels a running batch and keeps partial results', async () => {
    let started = 0
    let ctxRef: ReturnType<typeof setup>['ctx'] | null = null
    let runId = ''
    const t = fakeRunTrial({
      delayMs: 30,
      onStart: () => {
        if (++started === 2) void ctxRef!.jobs.cancel(ctxRef!.jobs.list({ kind: 'run' })[0]!.id)
      },
    })
    const { ctx, app } = setup(t.fn)
    ctxRef = ctx
    const out = await (await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: { paraphrase: 1, irrelevant: 1 }, repeats: 5, generator: 'claude', concurrency: 1 }))).json()
    runId = out.runs[0].id
    expect((await ctx.jobs.wait(out.job.id)).status).toBe('cancelled')
    const d = await (await app.request(`/api/runs/${runId}`)).json()
    expect(d.run.status).toBe('cancelled')
    expect(d.trials.length).toBeLessThan(10)
  })
})
