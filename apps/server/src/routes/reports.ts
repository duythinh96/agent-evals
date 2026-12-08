import { Hono } from 'hono'
import { z } from 'zod'
import { agentCli } from '@agent-evals/contracts'
import { aggregateSkill } from '@agent-evals/evaluator'
import type { AppContext } from '../context.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { EvalRepo } from '../db/evalRepo.ts'
import { HttpError, parseOr400 } from '../http.ts'
import { finalizeRun } from '../services/summaryGenerator.ts'
import { SkillService } from '../services/skills.ts'

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function reportRoutes(ctx: AppContext): Hono {
  const r = new Hono()
  const repo = new RunsRepo(ctx.db)
  const skills = new SkillService(ctx.paths.skillsDir)
  const evals = new EvalRepo(ctx.db)

  /** Mỗi skill (đã upload hoặc từng chạy): run gần nhất xong và tổng hợp nhanh. */
  r.get('/', (c) => {
    const names = [...new Set([...skills.list().map((s) => s.name), ...repo.skills()])].sort()
    return c.json(
      names.map((skill) => {
        const runs = repo.listRuns({ skill, limit: null })
        const latest = runs.find((x) => x.status === 'succeeded' && x.scores) ?? null
        return {
          skill,
          uploaded: skills.exists(skill),
          runs: runs.length,
          latest: latest && { id: latest.id, createdAt: latest.createdAt, scores: latest.scores, totals: latest.totals },
          costUsd: runs.reduce((a, x) => a + (x.totals?.costUsd ?? 0), 0),
        }
      }),
    )
  })

  r.get('/:skill', (c) => {
    const skill = c.req.param('skill')
    // Tổng hợp và xu hướng tính trên toàn bộ lịch sử; chỉ danh sách hiển thị bị giới hạn (`?limit`, mặc định 100).
    const all = repo.listRuns({ skill, limit: null })
    if (all.length === 0 && !skills.exists(skill)) throw new HttpError(404, `Không có skill ${skill}`)
    const limit = Math.max(1, Number(c.req.query('limit') ?? 100) || 100)
    return c.json({ summary: aggregateSkill(skill, all, repo.trialsBySkill(skill)), runs: all.slice(0, limit), runsTotal: all.length })
  })

  /**
   * Trang tổng hợp: summary mới nhất (của run chỉ định, hoặc run gần nhất có summary, hoặc run xong gần nhất)
   * cùng bảng record chung của run đó. `summary: null` khi chưa có.
   */
  r.get('/:skill/summary', (c) => {
    const skill = c.req.param('skill')
    const all = repo.listRuns({ skill, limit: null })
    const wanted = c.req.query('runId')
    const latestSummary = wanted ? evals.latestSummaryForRun(wanted) : evals.latestSummaryForSkill(skill)
    const run = (wanted ? repo.getRun(wanted) : latestSummary ? repo.getRun(latestSummary.runId) : all.find((x) => x.status === 'succeeded')) ?? null
    if (!run && !skills.exists(skill)) throw new HttpError(404, `Không có skill ${skill}`)
    if (wanted && (!run || run.skill !== skill)) throw new HttpError(404, 'Không có run của skill này')
    return c.json({ run, summary: latestSummary && run && latestSummary.runId === run.id ? latestSummary : run ? evals.latestSummaryForRun(run.id) : null, records: run ? evals.records(run.id) : [] })
  })

  /** Tạo lại summary (không chạy lại test, không chạy lại Claude eval). */
  r.post('/:skill/summary', async (c) => {
    const skill = c.req.param('skill')
    const body = parseOr400(z.object({ runId: z.string().optional(), cli: agentCli.default('claude') }), await c.req.json().catch(() => ({})))
    const run = body.runId ? repo.getRun(body.runId) : repo.listRuns({ skill, limit: null }).find((x) => x.status === 'succeeded')
    if (!run || run.skill !== skill) throw new HttpError(404, 'Không có run phù hợp để tổng hợp')
    if (run.status === 'running' || run.status === 'queued') throw new HttpError(409, 'Run đang chạy')
    const job = ctx.jobs.start('summary', `SUMMARY ${skill}`, (j) => finalizeRun(ctx, j, run.id, { cli: body.cli, claudeEval: false }))
    return c.json({ job, runId: run.id }, 202)
  })

  /** Xuất trial của một run dạng CSV. */
  r.get('/runs/:id/trials.csv', (c) => {
    const id = c.req.param('id')
    if (!repo.getRun(id)) throw new HttpError(404, 'Không có run')
    const cols = ['trialId', 'suite', 'category', 'repeat', 'status', 'expectTrigger', 'triggered', 'skillUsed', 'success', 'process', 'efficiency', 'toolCalls', 'turns', 'totalTokens', 'costUsd', 'durationMs', 'model', 'prompt', 'error']
    const rows = repo.trials(id).map((t) =>
      [t.trialId, t.suite, t.category, t.repeat + 1, t.status, t.expectTrigger, t.triggered, t.skillUsed, t.success, t.process?.score ?? '', t.efficiency ?? '', t.toolCalls, t.turns, t.usage.totalTokens, t.usage.costUsd, t.durationMs, t.model ?? '', t.prompt, t.error ?? ''].map(csvCell).join(','),
    )
    return c.body([cols.join(','), ...rows].join('\n'), 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="run-${id}.csv"` })
  })

  return r
}
