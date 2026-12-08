import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { Docker, readImageMeta, runTrial } from '@agent-evals/runner'
import { defaultAgents } from './agents/index.ts'
import { createApp } from './app.ts'
import type { AppContext } from './context.ts'
import { openDb } from './db/open.ts'
import { EvalRepo } from './db/evalRepo.ts'
import { RunsRepo } from './db/runsRepo.ts'
import { JobManager } from './jobs/jobManager.ts'
import { ensureDirs, resolvePaths } from './paths.ts'
import { defaultClaudeEval } from './services/claudeEval.ts'
import { startJanitor } from './services/maintenance.ts'

const paths = resolvePaths()
ensureDirs(paths)
const db = openDb(paths.dbFile)
const jobs = new JobManager(db, paths.jobsTmpDir)
const interrupted = jobs.recover()
if (interrupted) console.warn(`Đánh dấu failed ${interrupted} job bị gián đoạn do server khởi động lại`)
const stuckRuns = new RunsRepo(db).failInterruptedRuns(new Date().toISOString())
if (stuckRuns) console.warn(`Đánh dấu failed ${stuckRuns} run bị gián đoạn do server khởi động lại`)
const stuckSummaries = new EvalRepo(db).failInterruptedSummaries()
if (stuckSummaries) console.warn(`Đánh dấu failed ${stuckSummaries} summary bị gián đoạn do server khởi động lại`)

const ctx: AppContext = {
  paths,
  db,
  jobs,
  docker: new Docker(),
  agents: defaultAgents,
  claudeEval: defaultClaudeEval,
  activeRuns: new Set(),
  runTrial,
  imageMeta: readImageMeta,
  hostPiDir: process.env.PI_CODING_AGENT_DIR ?? join(homedir(), '.pi', 'agent'),
}
const app = createApp(ctx)
startJanitor(ctx)

// Bản build của web (npm start). Khi dev, Vite phục vụ UI và proxy /api.
// API không tồn tại trả JSON 404, không rơi xuống index.html của SPA.
app.all('/api/*', (c) => c.json({ error: 'Không có API này' }, 404))
if (existsSync(paths.webDist)) {
  const root = relative(process.cwd(), paths.webDist)
  app.use('/*', serveStatic({ root }))
  app.get('*', serveStatic({ root, path: 'index.html' }))
}

const port = Number(process.env.AGENT_EVALS_PORT ?? 4317)
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  console.log(`agent-evals server: http://127.0.0.1:${port}`)
})
