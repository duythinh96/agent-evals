import { Hono } from 'hono'
import type { AppContext } from './context.ts'
import { HttpError } from './http.ts'
import { runCleanup } from './services/maintenance.ts'
import { jobRoutes } from './routes/jobs.ts'
import { settingsRoutes } from './routes/settings.ts'
import { skillRoutes } from './routes/skills.ts'
import { suiteRoutes } from './routes/suites.ts'
import { runRoutes } from './routes/runs.ts'
import { reportRoutes } from './routes/reports.ts'
import { systemRoutes } from './routes/system.ts'

export function createApp(ctx: AppContext): Hono {
  const app = new Hono()

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message, details: err.details }, err.status)
    if (err instanceof SyntaxError) return c.json({ error: 'Body không phải JSON hợp lệ' }, 400)
    console.error(err)
    return c.json({ error: (err as Error).message || 'Lỗi máy chủ' }, 500)
  })

  app.get('/api/health', (c) => {
    const ok = ctx.db.prepare('SELECT 1 AS ok').get() as { ok: number }
    return c.json({ ok: true, db: ok.ok === 1 })
  })
  app.route('/api/system', systemRoutes(ctx))
  app.post('/api/maintenance/cleanup', async (c) => c.json(await runCleanup(ctx, { removeOldImages: true })))
  app.route('/api/jobs', jobRoutes(ctx))
  app.route('/api/settings', settingsRoutes(ctx))
  app.route('/api/skills', skillRoutes(ctx))
  app.route('/api/suites', suiteRoutes(ctx))
  app.route('/api/runs', runRoutes(ctx))
  app.route('/api/reports', reportRoutes(ctx))

  return app
}
