import { describe, expect, it } from 'vitest'
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { cpSync } from 'node:fs'
import { Docker, LABEL_RUN, readImageMeta, runTrial } from '@agent-evals/runner'
import { defaultAgents } from './agents/index.ts'
import { createApp } from './app.ts'
import type { AppContext } from './context.ts'
import { openDb } from './db/open.ts'
import { JobManager } from './jobs/jobManager.ts'
import { ensureDirs, resolvePaths } from './paths.ts'
import { defaultClaudeEval } from './services/claudeEval.ts'

// Đầu-cuối thật: Docker + image pi-runner + Pi (cấu hình từ ~/.pi/agent) + Claude sinh prompt.
// LIVE_PI_MODEL=provider/id để chọn model Pi. Tốn token, ~1–3 phút.
const EX = new URL('../../../packages/contracts/examples/', import.meta.url).pathname

describe('end-to-end run (live)', () => {
  it('uploads, builds, generates prompts, runs trials in Docker and scores', async () => {
    const root = mkdtempSync(join(tmpdir(), 'agent-evals-e2e-'))
    const paths = resolvePaths({ AGENT_EVALS_DATA_DIR: join(root, 'data'), AGENT_EVALS_TMP_DIR: join(root, 'tmp') })
    ensureDirs(paths)
    const db = openDb(paths.dbFile)
    const ctx: AppContext = {
      paths, db, jobs: new JobManager(db, paths.jobsTmpDir), docker: new Docker(), agents: defaultAgents, claudeEval: defaultClaudeEval,
      hostPiDir: join(homedir(), '.pi', 'agent'), activeRuns: new Set(), runTrial, imageMeta: readImageMeta,
    }
    const app = createApp(ctx)
    const json = (method: string, body: unknown) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

    // Cấu hình Pi từ máy (không auth), model tùy chọn.
    for (const f of ['settings.json', 'models.json']) {
      const src = join(ctx.hostPiDir, f)
      if (existsSync(src)) copyFileSync(src, join(paths.piConfigDir, f))
    }
    if (process.env.LIVE_PI_MODEL) {
      const cfg = await (await app.request('/api/settings')).json()
      await app.request('/api/settings', json('PUT', { runner: { ...cfg.runner, model: process.env.LIVE_PI_MODEL } }))
    }
    const build = await (await app.request('/api/settings/build', json('POST', {}))).json()
    expect((await ctx.jobs.wait(build.id)).status).toBe('succeeded')

    // Upload skill mẫu qua API, chép suite mẫu.
    const fd = new FormData()
    const files = ['SKILL.md', 'scripts/validate.sh', 'scripts/summarize.mjs']
    for (const f of files) fd.append('files', new Blob([await import('node:fs').then((fs) => fs.readFileSync(join(EX, 'skills/csv-summary', f)))]), f)
    fd.append('paths', JSON.stringify(files.map((f) => `csv-summary/${f}`)))
    expect((await app.request('/api/skills', { method: 'POST', body: fd })).status).toBe(201)
    cpSync(join(EX, 'testsuites/csv-summary-basic'), join(paths.testsuitesDir, 'csv-summary-basic'), { recursive: true })

    const res = await app.request('/api/runs', json('POST', { suites: ['csv-summary-basic'], categories: { canonical: 1, paraphrase: 1, irrelevant: 1 }, generator: 'claude', concurrency: 3 }))
    expect(res.status).toBe(202)
    const { job, runs } = await res.json()
    const done = await ctx.jobs.wait(job.id)
    const detail = await (await app.request(`/api/runs/${runs[0].id}`)).json()
    writeFileSync(join(tmpdir(), 'agent-evals-e2e-result.json'), JSON.stringify(detail, null, 2))
    expect(done.error).toBeUndefined()
    expect(detail.run.status).toBe('succeeded')
    expect(detail.trials).toHaveLength(3)
    expect(detail.run.scores.overall).not.toBeNull()
    expect(detail.run.env.stepsSource).toBe('parsed')
    const left = (await ctx.docker.listByLabel(LABEL_RUN)).filter((c) => c.labels[LABEL_RUN] === runs[0].id)
    expect(left).toEqual([])
  })
})
