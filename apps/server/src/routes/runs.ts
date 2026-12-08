import { Hono } from 'hono'
import { z } from 'zod'
import { agentCli, claudeEvalConfig } from '@agent-evals/contracts'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppContext } from '../context.ts'
import { EvalRepo } from '../db/evalRepo.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { HttpError, parseOr400 } from '../http.ts'
import { caseCategoryMatrix } from '../services/runMatrix.ts'
import { rerunErrorTrials, startRun, startRunBody } from '../services/runOrchestrator.ts'
import { finalizeRun } from '../services/summaryGenerator.ts'

const SAFE_ID = /^[A-Za-z0-9_.-]+$/

export function runRoutes(ctx: AppContext): Hono {
  const r = new Hono()
  const repo = new RunsRepo(ctx.db)

  r.post('/', async (c) => {
    const body = parseOr400(startRunBody, await c.req.json())
    if (body.claudeEval?.enabled && !(await ctx.claudeEval.supported())) throw new HttpError(400, 'Claude Code trên máy không có `claude plugin eval` (cần bản mới hơn), tắt Claude eval hoặc nâng cấp')
    return c.json(startRun(ctx, body), 202)
  })
  r.get('/', (c) =>
    c.json(
      repo.listRuns({
        ...(c.req.query('skill') ? { skill: c.req.query('skill')! } : {}),
        // `active=1`: mọi run đang chờ/chạy, không bị giới hạn bởi danh sách gần đây.
        ...(c.req.query('active') === '1' ? { active: true, limit: null } : { limit: Number(c.req.query('limit') ?? 50) }),
      }),
    ),
  )

  r.get('/:id', (c) => {
    const run = repo.getRun(c.req.param('id'))
    if (!run) throw new HttpError(404, 'Không có run')
    const trials = repo.trials(run.id)
    return c.json({ run, promptSets: repo.promptSets(run.id), trials, matrix: caseCategoryMatrix(trials) })
  })

  /** Bảng record chung của run (Pi và Claude eval). */
  r.get('/:id/records', (c) => {
    if (!repo.getRun(c.req.param('id'))) throw new HttpError(404, 'Không có run')
    return c.json(new EvalRepo(ctx.db).records(c.req.param('id')))
  })

  /** Chạy Claude eval cho run đã xong (rồi viết lại summary). Chỉ đánh giá, không sửa skill. */
  r.post('/:id/claude-eval', async (c) => {
    const run = repo.getRun(c.req.param('id'))
    if (!run) throw new HttpError(404, 'Không có run')
    if (run.status === 'running' || run.status === 'queued') throw new HttpError(409, 'Run đang chạy')
    if (!(await ctx.claudeEval.supported())) throw new HttpError(400, 'Claude Code trên máy không có `claude plugin eval` (cần bản mới hơn)')
    const body = parseOr400(z.object({ claudeEval: claudeEvalConfig.optional(), summaryCli: agentCli.nullable().optional() }), await c.req.json().catch(() => ({})))
    const cfg = { ...(body.claudeEval ?? run.config.claudeEval ?? claudeEvalConfig.parse({})), enabled: true }
    repo.saveRun({ ...run, config: { ...run.config, claudeEval: cfg } })
    const cli = body.summaryCli === undefined ? (run.config.summaryCli === 'off' ? null : (run.config.summaryCli ?? 'claude')) : body.summaryCli
    const job = ctx.jobs.start('claude-eval', `CLAUDE EVAL ${run.skill}`, (j) => finalizeRun(ctx, j, run.id, { cli, claudeEval: true }))
    return c.json({ job, runId: run.id }, 202)
  })

  /** Chạy lại riêng các trial lỗi (lỗi hạ tầng) của run đã kết thúc. */
  r.post('/:id/rerun-errors', (c) => c.json(rerunErrorTrials(ctx, c.req.param('id')), 202))

  r.post('/:id/cancel', (c) => {
    const run = repo.getRun(c.req.param('id'))
    if (!run?.jobId || !ctx.jobs.cancel(run.jobId)) throw new HttpError(409, 'Run không còn chạy')
    return c.json({ ok: true })
  })

  r.delete('/:id', (c) => {
    const run = repo.getRun(c.req.param('id'))
    if (!run) throw new HttpError(404, 'Không có run')
    if (run.status === 'running' || run.status === 'queued') throw new HttpError(409, 'Run đang chạy, hủy trước')
    repo.deleteRun(run.id)
    return c.json({ ok: true })
  })

  r.get('/:id/trials/:trialId', (c) => {
    const t = repo.getTrial(c.req.param('id'), c.req.param('trialId'))
    if (!t) throw new HttpError(404, 'Không có trial')
    // Kèm skill của run để giao diện (URL theo skill) kiểm tra đúng ngữ cảnh.
    return c.json({ ...t, skill: repo.getRun(t.runId)?.skill ?? null })
  })

  /** Log đầy đủ của trial trong .tmp (404 khi janitor đã dọn). `file`: events | stderr | changes. */
  r.get('/:id/trials/:trialId/log', (c) => {
    const { id, trialId } = c.req.param()
    if (!SAFE_ID.test(id) || !SAFE_ID.test(trialId)) throw new HttpError(400, 'id không hợp lệ')
    const name = { events: 'events.jsonl', stderr: 'stderr.log', changes: 'workspace-changes.txt' }[c.req.query('file') ?? 'events']
    if (!name) throw new HttpError(400, 'file không hợp lệ')
    const p = join(ctx.paths.runsTmpDir, id, trialId, name)
    if (!existsSync(p)) throw new HttpError(404, 'Log không còn (đã dọn theo retention)')
    return c.text(readFileSync(p, 'utf8'))
  })

  return r
}
