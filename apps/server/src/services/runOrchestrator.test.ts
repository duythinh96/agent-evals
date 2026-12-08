import { describe, expect, it } from 'vitest'
import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TrialRun, TrialSpec } from '@agent-evals/runner'
import { fakePiJsonl } from '../../../../packages/evaluator/src/fixtures.ts'
import { createApp } from '../app.ts'
import { RunsRepo } from '../db/runsRepo.ts'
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

const sleeps: number[] = []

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
  // Không chờ thật khi nghỉ giữa trial hoặc backoff; ghi lại thời gian cần chờ để test kiểm tra.
  ctx.sleep = async (ms) => {
    sleeps.push(ms)
  }
  cpSync(join(EX, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
  cpSync(join(EX, 'testsuites/csv-summary-basic'), join(ctx.paths.testsuitesDir, 'csv-summary-basic'), { recursive: true })
  return { ctx, app: createApp(ctx) }
}
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

describe('pool', () => {
  it('waits for active workers and skips pending work after a worker fails', async () => {
    const failure = new Error('Worker failed')
    let releaseWorker!: () => void
    const activeWorker = new Promise<void>((resolve) => { releaseWorker = resolve })
    const seen: number[] = []
    let settled = false
    const result = pool([1, 2, 3], 2, new AbortController().signal, async (item) => {
      seen.push(item)
      if (item === 1) throw failure
      await activeWorker
    }).catch((error: unknown) => {
      settled = true
      return error
    })

    await new Promise<void>((resolve) => setImmediate(resolve))
    const settledWhileWorkerWasActive = settled
    releaseWorker()

    expect(await result).toBe(failure)
    expect({ settledWhileWorkerWasActive, seen }).toEqual({
      settledWhileWorkerWasActive: false,
      seen: [1, 2],
    })
  })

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

describe('pacing and rate limit', () => {
  it('sleeps between trials of the same worker but not after the last one', async () => {
    const waits: number[] = []
    await pool([1, 2, 3], 1, new AbortController().signal, async () => {}, { delayMs: 7, sleep: async (ms) => void waits.push(ms) })
    expect(waits).toEqual([7, 7])
  })

  const startOne = (app: ReturnType<typeof setup>['app'], extra: Record<string, unknown> = {}) =>
    app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: { canonical: 1 }, repeats: 1, generator: 'seed', ...extra }))

  it.each(['Provider lỗi: 429: AGENT_RATE_LIMIT', '502 Bad Gateway', 'HTTP 503 Service Unavailable'])(
    'does not fail a trial on transient error "%s": waits the chosen seconds and retries',
    async (message) => {
      const { fn } = fakeRunTrial()
      let calls = 0
      const { ctx, app } = setup(async (docker, spec) => {
        const result = await fn(docker, spec)
        return ++calls <= 2 ? { ...result, status: 'error', error: message, exitCode: 1 } : result
      })
      sleeps.length = 0
      const { job, runs } = await (await startOne(app, { rateLimitSec: 20 })).json()
      await ctx.jobs.wait(job.id)
      const detail = await (await app.request(`/api/runs/${runs[0].id}`)).json()
      expect(calls).toBe(3)
      expect(detail.trials).toHaveLength(1)
      expect(detail.trials[0].status).toBe('ok')
      expect(detail.run.config.rateLimitSec).toBe(20)
      // Chờ đúng 20s trước mỗi lần thử lại, không tăng dần.
      expect(sleeps).toEqual([20_000, 20_000])
    },
  )

  it('passes the per-run thinking level to the trial and stores it in the run config', async () => {
    const seen: (string | undefined)[] = []
    const { fn } = fakeRunTrial({ onStart: (spec) => seen.push(spec.cfg.thinking) })
    const { ctx, app } = setup(fn)
    const { job, runs } = await (await startOne(app, { thinking: 'off' })).json()
    await ctx.jobs.wait(job.id)
    const detail = await (await app.request(`/api/runs/${runs[0].id}`)).json()
    expect(seen).toEqual(['off'])
    expect(detail.run.config.thinking).toBe('off')
    expect((await startOne(app, { thinking: 'ultra' })).status).toBe(400)
  })

  it('queues the post-run summary job after a successful run and keeps going when Claude eval cannot export a case', async () => {
    const { fn } = fakeRunTrial()
    const { ctx, app } = setup(fn)
    const summary = { verdict: 'good', headline: 'Ổn', scoreExplanation: 'Điểm cao', strengths: [], weaknesses: [], gaps: [], lowScoreAnalysis: [], sourceNotes: [] }
    ctx.agents.claude = fakeAgent('claude', () => ({ structured: summary }))
    const { job, runs } = await (await startOne(app, { claudeEval: { enabled: true, runs: 1, maxCostUsd: 0.5 } })).json()
    await ctx.jobs.wait(job.id)
    const post = ctx.jobs.list({ kind: 'summary' })
    expect(post).toHaveLength(1)
    expect((await ctx.jobs.wait(post[0]!.id)).status).toBe('succeeded')
    const res = await (await app.request(`/api/reports/csv-summary/summary?runId=${runs[0].id}`)).json()
    expect(res.summary.status).toBe('succeeded')
    // csv-summary-basic cần workspace nên không chuyển được sang Claude eval: chỉ có record Pi, summary vẫn có.
    expect(res.records.map((r: { source: string }) => r.source)).toEqual(['pi'])
    expect((await ctx.jobs.get(post[0]!.id))!.logTail.join('\n')).toMatch(/Claude eval lỗi/)
  })

  it('does not queue a post-run job when the summary is off and Claude eval is not enabled', async () => {
    const { ctx, app } = setup(fakeRunTrial().fn)
    const { job } = await (await startOne(app, { summaryCli: 'off' })).json()
    await ctx.jobs.wait(job.id)
    expect(ctx.jobs.list({ kind: 'summary' })).toHaveLength(0)
  })

  it('marks the run active while its trials run, so the janitor never touches its containers', async () => {
    const activeDuring: boolean[] = []
    let ctxRef: { activeRuns: Set<string> } | undefined
    const { fn } = fakeRunTrial({ onStart: (spec) => activeDuring.push(!!ctxRef?.activeRuns.has(spec.runId)) })
    const { ctx, app } = setup(fn)
    ctxRef = ctx
    const { job, runs } = await (await startOne(app)).json()
    await ctx.jobs.wait(job.id)
    expect(activeDuring).toEqual([true])
    expect(ctx.activeRuns.has(runs[0].id)).toBe(false)
  })

  it('does not retry a real failure', async () => {
    const { fn } = fakeRunTrial()
    let calls = 0
    const { ctx, app } = setup(async (docker, spec) => {
      calls++
      return { ...(await fn(docker, spec)), status: 'error', error: 'pi exit 1: tool crashed', exitCode: 1 }
    })
    const { job } = await (await startOne(app)).json()
    await ctx.jobs.wait(job.id)
    expect(calls).toBe(1)
  })

  it('records an infrastructure error after the retries and leaves it out of the score', async () => {
    const { fn } = fakeRunTrial()
    let calls = 0
    const { ctx, app } = setup(async (docker, spec) => {
      calls++
      return { ...(await fn(docker, spec)), status: 'error', error: '429 rate limit', exitCode: 1 }
    })
    const { job, runs } = await (await startOne(app)).json()
    await ctx.jobs.wait(job.id)
    const detail = await (await app.request(`/api/runs/${runs[0].id}`)).json()
    expect(calls).toBe(6)
    expect(detail.trials[0].status).toBe('error')
    expect(detail.run.scores.criteria.success).toBeNull()
    expect(detail.run.scores.grade).toBeNull()
  })

  it('waits the default 10 seconds between tests and rejects other levels', async () => {
    const { ctx, app } = setup()
    sleeps.length = 0
    const { job } = await (await startOne(app, { repeats: 2 })).json()
    await ctx.jobs.wait(job.id)
    expect(sleeps).toEqual([10_000])
    expect((await startOne(app, { rateLimitSec: 15 })).status).toBe(400)
  })
})

describe('run orchestration', () => {
  it('keeps trial records isolated across runs of the same suite', async () => {
    const { ctx, app } = setup()
    const runIds: string[] = []
    for (const repeats of [2, 1]) {
      const response = await app.request('/api/runs', post({
        suites: ['csv-summary-basic'], categories: { canonical: 1 }, repeats, generator: 'seed',
      }))
      expect(response.status).toBe(202)
      const { job, runs } = await response.json()
      expect((await ctx.jobs.wait(job.id)).status).toBe('succeeded')
      runIds.push(runs[0].id)
    }
    const [first, second] = await Promise.all(runIds.map(async (id) =>
      (await app.request(`/api/runs/${id}`)).json(),
    ))
    expect(first.trials).toHaveLength(2)
    expect(second.trials).toHaveLength(1)
    expect(first.trials.map((trial: { runId: string }) => trial.runId)).toEqual([runIds[0], runIds[0]])
    expect(second.trials[0].runId).toBe(runIds[1])
  })

  it('marks a cancelled queued run as terminal without starting trials', async () => {
    const { ctx, app } = setup(async () => {
      throw new Error('Queued run must never start a trial')
    })
    let release!: () => void
    const hold = new Promise<void>((resolve) => { release = resolve })
    const blocker = ctx.jobs.start('run', 'Hold the run slot', () => hold)
    try {
      const response = await app.request('/api/runs', post({
        suites: ['csv-summary-basic'], categories: { canonical: 1 }, generator: 'seed',
      }))
      expect(response.status).toBe(202)
      const { job, runs } = await response.json()
      expect(ctx.jobs.get(job.id)?.status).toBe('queued')
      const runUrl = `/api/runs/${runs[0].id}`
      expect((await app.request(`${runUrl}/cancel`, { method: 'POST' })).ok).toBe(true)
      expect((await ctx.jobs.wait(job.id)).status).toBe('cancelled')
      const detail = await (await app.request(runUrl)).json()
      expect(detail.trials).toHaveLength(0)
      expect(detail.run).toMatchObject({ status: 'cancelled', finishedAt: expect.any(String) })
    } finally {
      release()
      await ctx.jobs.wait(blocker.id)
    }
  })

  it('fails the run when the generator returns no usable prompts', async () => {
    const { ctx, app } = setup()
    const response = await app.request('/api/runs', post({
      suites: ['csv-summary-basic'], categories: { noisy: 1 }, generator: 'claude',
    }))
    expect(response.status).toBe(202)
    const { job, runs } = await response.json()
    expect((await ctx.jobs.wait(job.id)).status).toBe('failed')
    const detail = await (await app.request(`/api/runs/${runs[0].id}`)).json()
    expect(detail.trials).toHaveLength(0)
    expect(detail.run).toMatchObject({ status: 'failed', error: expect.any(String) })
  })

  it('records a trial error and completes the remaining trials', async () => {
    const { fn } = fakeRunTrial()
    const { ctx, app } = setup(async (docker, spec) => {
      const result = await fn(docker, spec)
      return spec.trialId.endsWith('__r1')
        ? { ...result, status: 'error', error: 'Pi exited with an error', exitCode: 1 }
        : result
    })
    const response = await app.request('/api/runs', post({
      suites: ['csv-summary-basic'], categories: { canonical: 1 }, repeats: 2, generator: 'seed',
    }))
    expect(response.status).toBe(202)
    const { job, runs } = await response.json()
    expect((await ctx.jobs.wait(job.id)).status).toBe('succeeded')
    const detail = await (await app.request(`/api/runs/${runs[0].id}`)).json()
    expect(detail.run).toMatchObject({ status: 'succeeded', totals: { errors: 1 } })
    expect(detail.trials).toHaveLength(2)
    expect(detail.trials).toEqual(expect.arrayContaining([
      expect.objectContaining({ repeat: 0, status: 'error' }),
      expect.objectContaining({ repeat: 1, status: 'ok' }),
    ]))
  })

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

describe('run extras', () => {
  it('extracts the pi-ext commit from installed packages or install commands', async () => {
    const { piExtCommit } = await import('./runOrchestrator.ts')
    expect(piExtCommit(['git:github.com/tomsej/pi-ext@e132c44b3b06f88f7fcfb67b80c91698d8c1814f'], [])).toBe('e132c44b3b06f88f7fcfb67b80c91698d8c1814f')
    expect(piExtCommit([], ['pi install git:github.com/tomsej/pi-ext@abcdef1'])).toBe('abcdef1')
    expect(piExtCommit([], ['npm i'])).toBeUndefined()
  })

  it('reuses the stored prompt set without calling a generator and lists active runs', async () => {
    const { ctx, app } = setup()
    const first = await (await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: { paraphrase: 1, irrelevant: 1 }, generator: 'claude' }))).json()
    expect((await ctx.jobs.wait(first.job.id)).status).toBe('succeeded')
    const before = (await (await app.request(`/api/runs/${first.runs[0].id}`)).json()).promptSets[0].prompts

    ctx.agents.claude = fakeAgent('claude', () => { throw new Error('generator must not be called') })
    const second = await (await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: {}, generator: 'claude', reusePromptsFrom: first.runs[0].id }))).json()
    expect((await ctx.jobs.wait(second.job.id)).status).toBe('succeeded')
    const detail = await (await app.request(`/api/runs/${second.runs[0].id}`)).json()
    expect(detail.promptSets[0]).toMatchObject({ generator: 'reuse', prompts: before })
    expect(detail.trials).toHaveLength(2)
    expect(detail.run.env.piExtCommit).toMatch(/^[0-9a-f]{7,40}$/)
    expect(await (await app.request('/api/runs?active=1')).json()).toEqual([])

    const missing = await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: {}, generator: 'seed', reusePromptsFrom: 'nope' }))
    expect(missing.status).toBe(404)
  })

  it('marks runs left queued or running by a previous server process as failed', async () => {
    const { ctx, app } = setup()
    const { RunsRepo } = await import('../db/runsRepo.ts')
    const repo = new RunsRepo(ctx.db)
    const out = await (await app.request('/api/runs', post({ suites: ['csv-summary-basic'], categories: { canonical: 1 }, generator: 'seed' }))).json()
    await ctx.jobs.wait(out.job.id)
    const run = repo.getRun(out.runs[0].id)!
    repo.saveRun({ ...run, status: 'running', finishedAt: undefined as never })
    expect(repo.failInterruptedRuns('2026-01-01T00:00:00Z')).toBe(1)
    expect(repo.getRun(run.id)).toMatchObject({ status: 'failed', error: expect.stringContaining('khởi động lại') })
  })
})

describe('rerun error trials', () => {
  const body = { suites: ['csv-summary-basic'], categories: { canonical: 1 }, repeats: 2, generator: 'seed' }

  it('reruns only the error trials of a finished run, updates them in place and rescores', async () => {
    const { fn } = fakeRunTrial()
    let healthy = false
    const seen: string[] = []
    const { ctx, app } = setup(async (docker, spec) => {
      seen.push(spec.trialId)
      const result = await fn(docker, spec)
      // Lỗi thật (không phải tạm thời) nên không được thử lại trong lượt đầu.
      return !healthy && spec.trialId.endsWith('__r1') ? { ...result, status: 'error', error: 'pi exit 1: crashed', exitCode: 1 } : result
    })
    const first = await (await app.request('/api/runs', post(body))).json()
    await ctx.jobs.wait(first.job.id)
    const runId = first.runs[0].id
    const before = await (await app.request(`/api/runs/${runId}`)).json()
    expect(before.trials.map((t: { status: string }) => t.status).sort()).toEqual(['error', 'ok'])
    expect(before.run.totals.errors).toBe(1)

    healthy = true
    seen.length = 0
    const response = await app.request(`/api/runs/${runId}/rerun-errors`, { method: 'POST' })
    expect(response.status).toBe(202)
    const { job, run } = await response.json()
    expect(run.id).toBe(runId)
    await ctx.jobs.wait(job.id)
    // Chỉ trial lỗi (r1) được chạy lại.
    expect(seen).toEqual([expect.stringMatching(/__r1$/)])
    const after = await (await app.request(`/api/runs/${runId}`)).json()
    expect(after.trials).toHaveLength(2)
    expect(after.trials.every((t: { status: string }) => t.status === 'ok')).toBe(true)
    expect(after.run).toMatchObject({ status: 'succeeded', totals: { errors: 0, trials: 2 } })
    expect(after.run.error).toBeUndefined()
    expect(after.run.jobId).toBe(job.id)
    // Hết lỗi nên không còn gì để chạy lại.
    expect((await app.request(`/api/runs/${runId}/rerun-errors`, { method: 'POST' })).status).toBe(400)
  })

  it('keeps the same rate limit and retry logic when rerunning', async () => {
    const { fn } = fakeRunTrial()
    let phase = 0
    const { ctx, app } = setup(async (docker, spec) => {
      const result = await fn(docker, spec)
      if (phase === 0) return { ...result, status: 'error', error: 'pi exit 1: crashed', exitCode: 1 }
      return phase++ === 1 ? { ...result, status: 'error', error: '503 Service Unavailable', exitCode: 1 } : result
    })
    const first = await (await app.request('/api/runs', post({ ...body, repeats: 1, rateLimitSec: 30 }))).json()
    await ctx.jobs.wait(first.job.id)
    phase = 1
    sleeps.length = 0
    const { job } = await (await app.request(`/api/runs/${first.runs[0].id}/rerun-errors`, { method: 'POST' })).json()
    await ctx.jobs.wait(job.id)
    expect(sleeps).toEqual([30_000])
    const after = await (await app.request(`/api/runs/${first.runs[0].id}`)).json()
    expect(after.trials[0].status).toBe('ok')
  })

  it('rejects unknown runs and runs that are still running', async () => {
    const { ctx, app } = setup()
    expect((await app.request('/api/runs/nope/rerun-errors', { method: 'POST' })).status).toBe(404)
    const first = await (await app.request('/api/runs', post({ ...body, repeats: 1 }))).json()
    await ctx.jobs.wait(first.job.id)
    const repo = new RunsRepo(ctx.db)
    repo.saveRun({ ...repo.getRun(first.runs[0].id)!, status: 'running' })
    expect((await app.request(`/api/runs/${first.runs[0].id}/rerun-errors`, { method: 'POST' })).status).toBe(409)
  })
})
