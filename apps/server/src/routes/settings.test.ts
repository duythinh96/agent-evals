import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from '../app.ts'
import { createTestContext } from '../testing.ts'

const json = (body: unknown, method = 'PUT') => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

describe('settings routes', () => {
  it('returns defaults with image tag and secrets hidden', async () => {
    const ctx = createTestContext()
    const res = await createApp(ctx).request('/api/settings')
    const body = await res.json()
    expect(body.runner.piVersion).toBe('1.6.1')
    expect(body.imageTag).toMatch(/^agent-evals\/pi-runner:/)
    expect(body.auth).toEqual({ present: false })
  })

  it('saves settings, auth and env without echoing secrets', async () => {
    const ctx = createTestContext()
    const app = createApp(ctx)
    const res = await app.request('/api/settings', json({ settings: { defaultModel: 'x' }, auth: '{"k":"secret"}', env: { OPENAI_API_KEY: 'sk-test' } }))
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text).not.toContain('secret')
    expect(text).not.toContain('sk-test')
    expect(JSON.parse(text)).toMatchObject({ settings: { defaultModel: 'x' }, auth: { present: true }, envKeys: ['OPENAI_API_KEY'] })
    expect(statSync(join(ctx.paths.piConfigDir, 'auth.json')).mode & 0o777).toBe(0o600)
    await app.request('/api/settings', json({ env: { OPENAI_API_KEY: '' }, auth: null }))
    const after = await (await app.request('/api/settings')).json()
    expect(after).toMatchObject({ auth: { present: false }, envKeys: [] })
  })

  it('masks secrets in models.json and keeps them on save', async () => {
    const ctx = createTestContext()
    const app = createApp(ctx)
    await app.request('/api/settings', json({ models: { providers: { p: { baseUrl: 'http://x', apiKey: 'sk-real', headers: { Authorization: 'Bearer t' } } } } }))
    const view = await (await app.request('/api/settings')).json()
    expect(JSON.stringify(view)).not.toContain('sk-real')
    expect(view.models.providers.p).toEqual({ baseUrl: 'http://x', apiKey: '********', headers: { Authorization: '********' } })
    view.models.providers.p.baseUrl = 'http://y'
    await app.request('/api/settings', json({ models: view.models }))
    const saved = JSON.parse(readFileSync(join(ctx.paths.piConfigDir, 'models.json'), 'utf8'))
    expect(saved.providers.p).toEqual({ baseUrl: 'http://y', apiKey: 'sk-real', headers: { Authorization: 'Bearer t' } })
  })

  it('rejects invalid runner config with field errors', async () => {
    const ctx = createTestContext()
    const res = await createApp(ctx).request('/api/settings', json({ runner: { piVersion: '' } }))
    expect(res.status).toBe(400)
    expect((await res.json()).details.length).toBeGreaterThan(0)
  })

  it('imports settings and models from host but not auth by default', async () => {
    const ctx = createTestContext()
    mkdirSync(ctx.hostPiDir, { recursive: true })
    writeFileSync(join(ctx.hostPiDir, 'settings.json'), '{"defaultModel":"host-model"}')
    writeFileSync(join(ctx.hostPiDir, 'auth.json'), '{}')
    const res = await createApp(ctx).request('/api/settings/import-host', json({}, 'POST'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.copied).toContain('settings.json')
    expect(body.config.settings.defaultModel).toBe('host-model')
    expect(existsSync(join(ctx.paths.piConfigDir, 'auth.json'))).toBe(false)
  })

  it('starts an image build job and reports docker failure', async () => {
    const ctx = createTestContext({ dockerExec: async () => ({ code: 1, signal: null, stdout: '', stderr: 'ERROR: failed to solve', timedOut: false, aborted: false }) })
    const res = await createApp(ctx).request('/api/settings/build', json({}, 'POST'))
    expect(res.status).toBe(202)
    const job = await res.json()
    const done = await ctx.jobs.wait(job.id)
    expect(done.status).toBe('failed')
    expect(done.error).toMatch(/failed to solve/)
    expect(readFileSync(ctx.jobs.logFile(job.id), 'utf8')).toBe('')
  })
  it('masks known secrets and reports exit code when verify fails', async () => {
    const ctx = createTestContext({
      dockerExec: async (args) => {
        if (args[0] === 'exec') return { code: 37, signal: null, stdout: '', stderr: 'auth failed with sk-super-secret', timedOut: false, aborted: false }
        return { code: 0, signal: null, stdout: args[0] === 'run' ? '1.6.1\n@@@\n{"packages":[]}' : 'cid', stderr: '', timedOut: false, aborted: false }
      },
    })
    mkdirSync(ctx.paths.piConfigDir, { recursive: true })
    writeFileSync(join(ctx.paths.piConfigDir, 'env.json'), JSON.stringify({ OPENAI_API_KEY: 'sk-super-secret' }))
    const res = await createApp(ctx).request('/api/settings/verify', json({}, 'POST'))
    const job = await res.json()
    const done = await ctx.jobs.wait(job.id)
    expect(done.status).toBe('failed')
    expect(done.error).toMatch(/exit 37/)
    const log = readFileSync(ctx.jobs.logFile(job.id), 'utf8')
    expect(log).not.toContain('sk-super-secret')
    expect(log).toContain('********')
  })
})
