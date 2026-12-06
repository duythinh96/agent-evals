import { describe, expect, it } from 'vitest'
import { createApp } from '../app.ts'
import { JobStore } from '../jobs/jobStore.ts'
import { createTestContext } from '../testing.ts'

describe('maintenance', () => {
  it('cleans containers of inactive runs and old non-run jobs', async () => {
    const removed: string[] = []
    const ctx = createTestContext({
      dockerExec: async (args) => {
        if (args[0] === 'rm') removed.push(args.at(-1)!)
        const stdout = args[0] === 'ps' ? `x\texited\tagent-evals.run=old-run,agent-evals.created=${Date.now()}\ny\trunning\tagent-evals.run=live,agent-evals.created=${Date.now()}\n` : ''
        return { code: 0, signal: null, stdout, stderr: '', timedOut: false, aborted: false }
      },
    })
    ctx.activeRuns.add('live')
    const store = new JobStore(ctx.db)
    store.save({ id: 'old', kind: 'suite-gen', title: 't', status: 'succeeded', progress: null, logTail: [], createdAt: '2020-01-01', finishedAt: '2020-01-01' })
    store.save({ id: 'oldrun', kind: 'run', title: 't', status: 'succeeded', progress: null, logTail: [], createdAt: '2020-01-01', finishedAt: '2020-01-01' })
    const r = await (await createApp(ctx).request('/api/maintenance/cleanup', { method: 'POST' })).json()
    expect(r).toMatchObject({ containers: 1, jobs: 1 })
    expect(removed).toEqual(['x'])
    expect(store.get('oldrun')).not.toBeNull()
  })

  it('keeps a live run container but removes it once it is older than the max age', async () => {
    const removed: string[] = []
    const now = Date.now()
    const ctx = createTestContext({
      dockerExec: async (args) => {
        if (args[0] === 'rm') removed.push(args.at(-1)!)
        const stdout = args[0] === 'ps'
          ? `fresh\trunning\tagent-evals.run=live,agent-evals.created=${now}\nstale\trunning\tagent-evals.run=live,agent-evals.created=${now - 3 * 3600_000}\n`
          : ''
        return { code: 0, signal: null, stdout, stderr: '', timedOut: false, aborted: false }
      },
    })
    ctx.activeRuns.add('live')
    await createApp(ctx).request('/api/maintenance/cleanup', { method: 'POST' })
    // containerMaxAgeMin mặc định 120: bản 3 giờ tuổi bị xóa dù run còn hoạt động, bản mới thì giữ.
    expect(removed).toEqual(['stale'])
  })
})
