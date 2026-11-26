import { Hono } from 'hono'
import type { AppContext } from './context.ts'
import { HttpError } from './http.ts'

export function createApp(ctx: AppContext): Hono {
  const app = new Hono()

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message, details: err.details }, err.status)
    console.error(err)
    return c.json({ error: 'Lỗi máy chủ' }, 500)
  })

  app.get('/api/health', (c) => {
    const ok = ctx.db.prepare('SELECT 1 AS ok').get() as { ok: number }
    return c.json({ ok: true, db: ok.ok === 1 })
  })

  return app
}
