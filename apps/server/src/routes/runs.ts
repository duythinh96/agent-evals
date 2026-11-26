import { Hono } from 'hono'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppContext } from '../context.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { HttpError, parseOr400 } from '../http.ts'
import { startRun, startRunBody } from '../services/runOrchestrator.ts'

const SAFE_ID = /^[A-Za-z0-9_.-]+$/

export function runRoutes(ctx: AppContext): Hono {
  const r = new Hono()
  const repo = new RunsRepo(ctx.db)

  r.post('/', async (c) => c.json(startRun(ctx, parseOr400(startRunBody, await c.req.json())), 202))
  r.get('/', (c) => c.json(repo.listRuns({ ...(c.req.query('skill') ? { skill: c.req.query('skill')! } : {}), limit: Number(c.req.query('limit') ?? 50) })))

  r.get('/:id', (c) => {
    const run = repo.getRun(c.req.param('id'))
    if (!run) throw new HttpError(404, 'Không có run')
    return c.json({ run, promptSets: repo.promptSets(run.id), trials: repo.trials(run.id) })
  })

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
    return c.json(t)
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
