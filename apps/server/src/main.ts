import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { existsSync } from 'node:fs'
import { relative } from 'node:path'
import { createApp } from './app.ts'
import { openDb } from './db/open.ts'
import { ensureDirs, resolvePaths } from './paths.ts'

const paths = resolvePaths()
ensureDirs(paths)
const db = openDb(paths.dbFile)
const app = createApp({ paths, db })

// Bản build của web (npm start). Khi dev, Vite phục vụ UI và proxy /api.
if (existsSync(paths.webDist)) {
  const root = relative(process.cwd(), paths.webDist)
  app.use('/*', serveStatic({ root }))
  app.get('*', serveStatic({ root, path: 'index.html' }))
}

const port = Number(process.env.AGENT_EVALS_PORT ?? 4317)
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  console.log(`agent-evals server: http://127.0.0.1:${port}`)
})
