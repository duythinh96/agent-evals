import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { openDb } from '../db/open.ts'
import { JobManager } from './jobManager.ts'
import { JobStore } from './jobStore.ts'
import { createTestContext } from '../testing.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('JobManager', () => {
  it('runs a job, keeps log tail and result, writes full log', async () => {
    const { jobs } = createTestContext()
    const j = jobs.start('verify', 't', async (ctx) => {
      ctx.log('line 1')
      ctx.progress(1, 2, 'half')
      return { ok: 1 }
    })
    const done = await jobs.wait(j.id)
    expect(done).toMatchObject({ status: 'succeeded', result: { ok: 1 }, logTail: ['line 1'], progress: { done: 1, total: 2 } })
    expect(readFileSync(jobs.logFile(j.id), 'utf8')).toBe('line 1\n')
    expect(jobs.list()[0]!.id).toBe(j.id)
  })

  it('marks thrown errors as failed', async () => {
    const { jobs } = createTestContext()
    const j = jobs.start('verify', 't', async () => {
      throw new Error('nope')
    })
    expect(await jobs.wait(j.id)).toMatchObject({ status: 'failed', error: 'nope' })
  })

  it('cancels running jobs through the abort signal', async () => {
    const { jobs } = createTestContext()
    const j = jobs.start('run', 't', (ctx) => new Promise((_, reject) => ctx.signal.addEventListener('abort', () => reject(new Error('aborted')))))
    await sleep(10)
    expect(jobs.cancel(j.id)).toBe(true)
    expect((await jobs.wait(j.id)).status).toBe('cancelled')
  })

  it('respects per-kind concurrency limits', async () => {
    const { db, paths } = createTestContext()
    const jobs = new JobManager(db, paths.jobsTmpDir, { run: 1 })
    let release: () => void = () => {}
    const a = jobs.start('run', 'a', () => new Promise<void>((r) => (release = r)))
    const b = jobs.start('run', 'b', async () => 'b')
    await sleep(10)
    expect(jobs.get(b.id)!.status).toBe('queued')
    release()
    await jobs.wait(a.id)
    expect((await jobs.wait(b.id)).status).toBe('succeeded')
  })

  it('cancels queued jobs without running them', async () => {
    const { db, paths } = createTestContext()
    const jobs = new JobManager(db, paths.jobsTmpDir, { run: 1 })
    let release: () => void = () => {}
    jobs.start('run', 'a', () => new Promise<void>((r) => (release = r)))
    let ran = false
    const b = jobs.start('run', 'b', async () => void (ran = true))
    jobs.cancel(b.id)
    release()
    expect((await jobs.wait(b.id)).status).toBe('cancelled')
    expect(ran).toBe(false)
  })

  it('fails interrupted jobs on recover', () => {
    const db = openDb(':memory:')
    const store = new JobStore(db)
    store.save({ id: 'x', kind: 'run', title: 't', status: 'running', progress: null, logTail: [], createdAt: 'now' })
    const jobs = new JobManager(db, createTestContext().paths.jobsTmpDir)
    expect(jobs.recover()).toBe(1)
    expect(jobs.get('x')).toMatchObject({ status: 'failed' })
    expect(existsSync(jobs.logFile('x'))).toBe(false)
  })
})
