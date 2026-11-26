import type { Context } from 'hono'
import { streamSSE } from 'hono/streaming'
import type { Job } from '@agent-evals/contracts'
import type { JobManager } from './jobs/jobManager.ts'

const DONE = new Set(['succeeded', 'failed', 'cancelled'])

/** Stream trạng thái một job tới khi xong. */
export function jobEvents(c: Context, jobs: JobManager, id: string) {
  return streamSSE(c, async (stream) => {
    let resolveDone: () => void = () => {}
    const done = new Promise<void>((r) => (resolveDone = r))
    const send = (j: Job) => {
      if (j.id !== id) return
      void stream.writeSSE({ event: 'job', data: JSON.stringify(j) })
      if (DONE.has(j.status)) resolveDone()
    }
    jobs.on('update', send)
    stream.onAbort(() => resolveDone())
    const now = jobs.get(id)
    if (now) send(now)
    const ping = setInterval(() => void stream.writeSSE({ event: 'ping', data: '' }), 15_000)
    await done
    clearInterval(ping)
    jobs.off('update', send)
  })
}
