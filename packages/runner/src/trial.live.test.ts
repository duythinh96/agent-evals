import { describe, expect, it } from 'vitest'
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { testCase } from '@agent-evals/contracts'
import { defaultRunnerConfig } from './defaults.ts'
import { Docker, LABEL_RUN } from './docker.ts'
import { buildImage, readImageMeta } from './image.ts'
import { runTrial } from './trial.ts'

// Cần Docker, image (tự build nếu thiếu) và một model Pi dùng được từ container.
// Cấu hình lấy từ ~/.pi/agent (settings.json, models.json); đặt LIVE_PI_MODEL=provider/id để chọn model.
const EXAMPLES = new URL('../../contracts/examples/', import.meta.url).pathname

describe('runTrial (live)', () => {
  it('runs the example skill in a fresh container and cleans up', async () => {
    const docker = new Docker()
    const cfg = { ...defaultRunnerConfig(), ...(process.env.LIVE_PI_MODEL ? { model: process.env.LIVE_PI_MODEL } : {}) }
    const built = await buildImage(docker, cfg)
    expect(built.ok).toBe(true)
    const meta = await readImageMeta(docker, built.tag)
    const cfgDir = mkdtempSync(join(tmpdir(), 'live-cfg-'))
    for (const f of ['settings.json', 'models.json']) {
      const src = join(homedir(), '.pi', 'agent', f)
      if (existsSync(src)) copyFileSync(src, join(cfgDir, f))
    }
    const suiteDir = join(EXAMPLES, 'testsuites/csv-summary-basic')
    const tc = testCase.parse(JSON.parse(readFileSync(join(suiteDir, 'index.json'), 'utf8')))
    const r = await runTrial(docker, {
      runId: `live-${Date.now()}`, trialId: 't1', image: built.tag, imagePackages: meta.packages, cfg, piConfigDir: cfgDir,
      skillName: 'csv-summary', skillDir: join(EXAMPLES, 'skills/csv-summary'), suiteDir, testCase: tc,
      prompt: { id: 'p1', category: 'explicit', text: '/skill:csv-summary summarize sales.csv into summary.md', expectTrigger: 'n/a' },
      outDir: mkdtempSync(join(tmpdir(), 'live-trial-')),
    })
    const events = readFileSync(r.eventsPath, 'utf8')
    console.log(`status=${r.status} wall=${r.wallMs}ms checks=${JSON.stringify(r.checks)} error=${r.error ?? ''}`)
    expect(events).toContain('"type":"session"')
    expect(events).toContain('"type":"agent_settled"')
    expect(['ok', 'error']).toContain(r.status)
    expect(await docker.listByLabel(LABEL_RUN).then((l) => l.filter((c) => c.labels[LABEL_RUN]?.startsWith('live-')))).toEqual([])
  })
})
