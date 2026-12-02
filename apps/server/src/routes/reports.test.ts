import { describe, expect, it } from 'vitest'
import { cpSync } from 'node:fs'
import { join } from 'node:path'
import { testCase } from '@agent-evals/contracts'
import { evaluateTrial, scoreRun } from '@agent-evals/evaluator'
import { fakePiJsonl } from '../../../../packages/evaluator/src/fixtures.ts'
import { createApp } from '../app.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { createTestContext } from '../testing.ts'

const EX = new URL('../../../../packages/contracts/examples/', import.meta.url).pathname
const LOC = '/root/.pi/agent/skills/csv-summary/SKILL.md'
const tc = testCase.parse({ schemaVersion: 1, skill: 'csv-summary', case: 'basic', prompt: 'p', expect: { success: [{ type: 'output_matches', pattern: 'Rows' }] } })

function seed(repo: RunsRepo, id: string, createdAt: string, triggered: boolean) {
  const t = evaluateTrial({
    trialId: `${id}-t`, runId: id, suite: 'csv-summary-basic', repeat: 0, skill: 'csv-summary',
    prompt: { id: 'canonical-1', category: 'canonical', text: 'Summarize, "now"', expectTrigger: 'must' },
    testCase: tc, processSpec: null, eventsJsonl: fakePiJsonl({ skills: { 'csv-summary': LOC }, calls: triggered ? [{ tool: 'read', args: { path: LOC } }] : [], finalText: triggered ? 'Rows: 3' : 'no' }),
    external: [], status: 'ok', wallMs: 100, defaultBudget: {},
  })
  const s = scoreRun([t])
  repo.saveRun({ id, batchId: 'b', skill: 'csv-summary', status: 'succeeded', config: { skill: 'csv-summary', suites: ['csv-summary-basic'], categories: { canonical: 1 }, repeats: 1, generator: 'seed' }, env: null, scores: s.scores, byCategory: s.byCategory, bySuite: s.bySuite, totals: s.totals, createdAt })
  return t
}

function storeTrial(ctx: ReturnType<typeof createTestContext>, trial: ReturnType<typeof seed>) {
  ctx.db.prepare('INSERT INTO trials (id, run_id, skill, data, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(trial.trialId, trial.runId, 'csv-summary', JSON.stringify(trial), new Date().toISOString())
}

describe('report routes', () => {
  it('summarizes skills, pools runs and exports CSV', async () => {
    const ctx = createTestContext()
    cpSync(join(EX, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
    const repo = new RunsRepo(ctx.db)
    storeTrial(ctx, seed(repo, 'r1', '2026-01-01T00:00:00Z', true))
    storeTrial(ctx, seed(repo, 'r2', '2026-01-02T00:00:00Z', false))
    const app = createApp(ctx)
    const list = await (await app.request('/api/reports')).json()
    expect(list).toMatchObject([{ skill: 'csv-summary', uploaded: true, runs: 2, latest: { id: 'r2' } }])
    const rep = await (await app.request('/api/reports/csv-summary')).json()
    expect(rep.summary.trend.map((x: { runId: string }) => x.runId)).toEqual(['r1', 'r2'])
    expect(rep.summary.pooled.scores.successRate).toBe(50)
    expect(rep.summary.pooled.scores.triggerRate).toBe(50)
    const csv = await (await app.request('/api/reports/runs/r1/trials.csv')).text()
    expect(csv.split('\n')[0]).toMatch(/^trialId,suite,category/)
    expect(csv).toContain('"Summarize, ""now"""')
    expect((await app.request('/api/reports/nope')).status).toBe(404)
  })

  it('returns the prompt and evidence for a trial that failed to trigger', async () => {
    const ctx = createTestContext()
    const trial = seed(new RunsRepo(ctx.db), 'failed-trigger', '2026-01-01T00:00:00Z', false)
    storeTrial(ctx, trial)
    const response = await createApp(ctx).request(`/api/runs/${trial.runId}/trials/${trial.trialId}`)

    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result).toMatchObject({
      prompt: 'Summarize, "now"',
      category: 'canonical',
      expectTrigger: 'must',
      triggered: false,
      steps: [],
    })
    expect(result).not.toHaveProperty('triggerEvidence')
  })

  it('includes all completed runs in the skill report after 500 runs', async () => {
    const ctx = createTestContext()
    const repo = new RunsRepo(ctx.db)
    for (let index = 0; index < 501; index++) {
      const createdAt = new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString()
      storeTrial(ctx, seed(repo, `run-${index}`, createdAt, true))
    }
    const response = await createApp(ctx).request('/api/reports/csv-summary')

    expect(response.status).toBe(200)
    const { summary } = await response.json()
    expect(summary).toMatchObject({ runs: 501, totals: { trials: 501 } })
    expect(summary.trend).toHaveLength(501)
  })

  it('keeps the list limited but aggregates the full history, with a case x category matrix per run', async () => {
    const ctx = createTestContext()
    const repo = new RunsRepo(ctx.db)
    storeTrial(ctx, seed(repo, 'r1', '2026-01-01T00:00:00Z', true))
    storeTrial(ctx, seed(repo, 'r2', '2026-01-02T00:00:00Z', false))
    const app = createApp(ctx)
    const rep = await (await app.request('/api/reports/csv-summary?limit=1')).json()
    expect(rep.runs).toHaveLength(1)
    expect(rep).toMatchObject({ runsTotal: 2, summary: { runs: 2 } })
    const detail = await (await app.request('/api/runs/r1')).json()
    expect(detail.matrix['csv-summary-basic'].canonical).toMatchObject({ trials: 1, success: 100 })
  })
})
