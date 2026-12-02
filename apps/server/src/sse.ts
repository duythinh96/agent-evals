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
    let chain: Promise<unknown> = Promise.resolve()
    const send = (j: Job) => {
      if (j.id !== id) return
      // Nối tuần tự và chỉ kết thúc stream sau khi sự kiện cuối đã ghi xong.
      chain = chain.then(() => stream.writeSSE({ event: 'job', data: JSON.stringify(j) })).catch(() => {})
      if (DONE.has(j.status)) void chain.then(resolveDone)
    }
    jobs.on('update', send)
    stream.onAbort(() => resolveDone())
    const now = jobs.get(id)
    if (now) send(now)
    const ping = setInterval(() => void stream.writeSSE({ event: 'ping', data: '' }), 15_000)
    await done
    await chain
    clearInterval(ping)
    jobs.off('update', send)
  })
}
