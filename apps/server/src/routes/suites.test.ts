import { describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from '../app.ts'
import { createTestContext, fakeAgent } from '../testing.ts'

const EXAMPLES = new URL('../../../../packages/contracts/examples/', import.meta.url).pathname

function writeCase(cwd: string, folder: string, index: unknown) {
  mkdirSync(join(cwd, 'out', folder), { recursive: true })
  writeFileSync(join(cwd, 'out', folder, 'index.json'), JSON.stringify(index))
}
const idx = (c: string, extra: object = {}) => ({ schemaVersion: 1, skill: 'csv-summary', case: c, prompt: 'Summarize data.csv', ...extra })

function setup(behave: Parameters<typeof fakeAgent>[1]) {
  const ctx = createTestContext({ agents: { claude: fakeAgent('claude', behave) } })
  cpSync(join(EXAMPLES, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
  return { ctx, app: createApp(ctx) }
}
const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

describe('suite generation', () => {
  it('validates agent output and moves valid cases into testsuites', async () => {
    let prompt = ''
    const { ctx, app } = setup((o) => {
      prompt = o.prompt
      expect(existsSync(join(o.cwd, 'skill', 'SKILL.md'))).toBe(true)
      expect(existsSync(join(o.cwd, 'SCHEMA.json'))).toBe(true)
      writeCase(o.cwd, 'csv-summary-basic', idx('basic'))
    })
    const res = await app.request('/api/suites/generate', post({ skill: 'csv-summary', cli: 'claude', request: 'test file rỗng' }))
    expect(res.status).toBe(202)
    const job = await ctx.jobs.wait((await res.json()).id)
    expect(job.status).toBe('succeeded')
    expect(job.result).toMatchObject({ created: ['csv-summary-basic'] })
    expect(prompt).toContain('test file rỗng')
    // workspace/ được tạo nếu agent quên.
    expect(existsSync(join(ctx.paths.testsuitesDir, 'csv-summary-basic', 'workspace'))).toBe(true)
    const list = await (await app.request('/api/suites?skill=csv-summary')).json()
    expect(list).toMatchObject([{ id: 'csv-summary-basic', valid: true, prompt: 'Summarize data.csv' }])
  })

  it('asks the agent to fix invalid cases once, then keeps only valid ones', async () => {
    const { ctx, app } = setup((o, call) => {
      if (call === 0) {
        writeCase(o.cwd, 'csv-summary-good', idx('good'))
        writeCase(o.cwd, 'wrong-name', idx('bad'))
      } else expect(o.prompt).toContain('out/wrong-name')
    })
    const job = await ctx.jobs.wait((await (await app.request('/api/suites/generate', post({ skill: 'csv-summary', cli: 'claude' }))).json()).id)
    expect(job.status).toBe('succeeded')
    expect(job.result).toMatchObject({ created: ['csv-summary-good'], invalid: [{ folder: 'wrong-name' }] })
  })

  it('returns the completed suite job to a client that opens a new stream', async () => {
    const { ctx, app } = setup((o) => writeCase(o.cwd, 'csv-summary-basic', idx('basic')))
    const response = await app.request('/api/suites/generate', post({ skill: 'csv-summary', cli: 'claude' }))
    const { id } = await response.json()
    const firstConnection = await app.request(`/api/jobs/${id}/events`)
    await firstConnection.body?.cancel()

    await ctx.jobs.wait(id)
    const reconnect = await app.request(`/api/jobs/${id}/events`)
    const events = await reconnect.text()

    expect(events).toContain('"status":"succeeded"')
    expect(events).toContain('csv-summary-basic')
  })

  it('fails without publishing a suite whose workspace is a file', async () => {
    const { ctx, app } = setup((o) => {
      writeCase(o.cwd, 'csv-summary-basic', idx('basic'))
      writeFileSync(join(o.cwd, 'out', 'csv-summary-basic', 'workspace'), 'not a directory')
    })
    const response = await app.request('/api/suites/generate', post({ skill: 'csv-summary', cli: 'claude' }))
    expect(response.status).toBe(202)
    const job = await ctx.jobs.wait((await response.json()).id)

    expect(job.status).toBe('failed')
    expect(existsSync(join(ctx.paths.testsuitesDir, 'csv-summary-basic'))).toBe(false)
  })

  it('renames the case on conflict instead of overwriting', async () => {
    const { ctx, app } = setup((o) => writeCase(o.cwd, 'csv-summary-basic', idx('basic')))
    for (let i = 0; i < 2; i++) await ctx.jobs.wait((await (await app.request('/api/suites/generate', post({ skill: 'csv-summary', cli: 'claude' }))).json()).id)
    const moved = JSON.parse(readFileSync(join(ctx.paths.testsuitesDir, 'csv-summary-basic-2', 'index.json'), 'utf8'))
    expect(moved.case).toBe('basic-2')
  })

  it('retries once and fails when the agent produces no cases', async () => {
    let attempts = 0
    const { ctx, app } = setup((options) => {
      attempts += 1
      if (attempts === 2) expect(options.prompt).toContain('Agent không tạo case nào')
    })
    const response = await app.request('/api/suites/generate', post({ skill: 'csv-summary', cli: 'claude' }))
    expect(response.status).toBe(202)
    const job = await ctx.jobs.wait((await response.json()).id)

    expect(attempts).toBe(2)
    expect(job).toMatchObject({ status: 'failed', error: expect.stringContaining('Không có case hợp lệ') })
    expect(await (await app.request('/api/suites?skill=csv-summary')).json()).toEqual([])
  })

  it('fails the job when the agent errors or writes nothing', async () => {
    const { ctx, app } = setup(() => ({ ok: false, error: 'claude exit 1' }))
    const job = await ctx.jobs.wait((await (await app.request('/api/suites/generate', post({ skill: 'csv-summary', cli: 'claude' }))).json()).id)
    expect(job).toMatchObject({ status: 'failed', error: 'claude exit 1' })
    const res = await app.request('/api/suites/generate', post({ skill: 'nope', cli: 'claude' }))
    expect(res.status).toBe(404)
  })
})

describe('suite routes', () => {
  it('shows details, edits index.json with validation and deletes', async () => {
    const { ctx, app } = setup(() => {})
    cpSync(join(EXAMPLES, 'testsuites/csv-summary-basic'), join(ctx.paths.testsuitesDir, 'csv-summary-basic'), { recursive: true })
    const d = await (await app.request('/api/suites/csv-summary-basic')).json()
    expect(d.testCase.expect.success).toHaveLength(3)
    expect(await (await app.request('/api/suites/csv-summary-basic/file?path=workspace/sales.csv')).text()).toContain('north')
    const bad = await app.request('/api/suites/csv-summary-basic', { method: 'PUT', body: JSON.stringify({ ...d.index, prompt: '' }) })
    expect(bad.status).toBe(400)
    const good = await app.request('/api/suites/csv-summary-basic', { method: 'PUT', body: JSON.stringify({ ...d.index, prompt: 'new' }) })
    expect((await good.json()).prompt).toBe('new')
    expect((await app.request('/api/suites/csv-summary-basic', { method: 'DELETE' })).status).toBe(200)
  })
})
