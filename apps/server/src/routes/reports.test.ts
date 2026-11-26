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
  repo.saveTrial('csv-summary', t)
}

describe('report routes', () => {
  it('summarizes skills, pools runs and exports CSV', async () => {
    const ctx = createTestContext()
    cpSync(join(EX, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
    const repo = new RunsRepo(ctx.db)
    seed(repo, 'r1', '2026-01-01T00:00:00Z', true)
    seed(repo, 'r2', '2026-01-02T00:00:00Z', false)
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
})
