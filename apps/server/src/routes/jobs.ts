import { Hono } from 'hono'
import { createReadStream, existsSync } from 'node:fs'
import { Readable } from 'node:stream'
import { jobKind } from '@agent-evals/contracts'
import type { AppContext } from '../context.ts'
import { HttpError } from '../http.ts'
import { jobEvents } from '../sse.ts'

export function jobRoutes(ctx: AppContext): Hono {
  const r = new Hono()
  r.get('/', (c) => {
    const kind = c.req.query('kind')
    const parsed = kind ? jobKind.safeParse(kind) : null
    if (parsed && !parsed.success) throw new HttpError(400, `kind không hợp lệ: ${kind}`)
    return c.json(ctx.jobs.list({ ...(parsed?.success ? { kind: parsed.data } : {}), limit: Number(c.req.query('limit') ?? 50) }))
  })
  r.get('/:id', (c) => {
    const j = ctx.jobs.get(c.req.param('id'))
    if (!j) throw new HttpError(404, 'Không tìm thấy job')
    return c.json(j)
  })
  r.get('/:id/events', (c) => {
    const id = c.req.param('id')
    if (!ctx.jobs.get(id)) throw new HttpError(404, 'Không tìm thấy job')
    return jobEvents(c, ctx.jobs, id)
  })
  r.get('/:id/log', (c) => {
    const f = ctx.jobs.logFile(c.req.param('id'))
    if (!existsSync(f)) throw new HttpError(404, 'Log không còn (đã dọn hoặc job chưa ghi log)')
    return new Response(Readable.toWeb(createReadStream(f)) as ReadableStream, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
  })
  r.post('/:id/cancel', (c) => {
    if (!ctx.jobs.cancel(c.req.param('id'))) throw new HttpError(409, 'Job không còn chạy')
    return c.json({ ok: true })
  })
  return r
}
