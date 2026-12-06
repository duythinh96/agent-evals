import { useEffect, useRef, useState } from 'react'
import { api } from '../api.ts'
import type { Job } from '../types.ts'

const DONE = ['succeeded', 'failed', 'cancelled']

export function statusBadge(status: string) {
  const cls = status === 'succeeded' ? 'ok' : status === 'failed' ? 'bad' : status === 'cancelled' ? 'warn' : ''
  return <span className={`badge ${cls}`}>{status}</span>
}

/** Theo dõi một job qua SSE: trạng thái, tiến độ, đuôi log, nút hủy. Job chạy ở server nên rời trang không ảnh hưởng. */
export function JobPanel({ jobId, onDone, compact }: { jobId: string; onDone?: (j: Job) => void; compact?: boolean }) {
  const [job, setJob] = useState<Job | null>(null)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const logRef = useRef<HTMLPreElement>(null)

  useEffect(() => {
    setJob(null)
    const es = new EventSource(`/api/jobs/${jobId}/events`)
    let finished = false
    es.addEventListener('job', (ev) => {
      const j = JSON.parse((ev as MessageEvent).data) as Job
      setJob(j)
      if (DONE.includes(j.status) && !finished) {
        finished = true
        es.close()
        onDoneRef.current?.(j)
      }
    })
    es.onerror = () => {
      // Mất kết nối SSE: lấy trạng thái một lần; EventSource tự kết nối lại nếu job còn chạy.
      void api<Job>(`/api/jobs/${jobId}`).then(setJob).catch(() => {})
    }
    return () => es.close()
  }, [jobId])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [job?.logTail.length])

  if (!job) return <div className="muted"><span className="spinner" /> Đang tải job…</div>
  const running = !DONE.includes(job.status)
  return (
    <div className="stack">
      <div className="row">
        {running && <span className="spinner" />}
        <strong>{job.title}</strong>
        {statusBadge(job.status)}
        {job.progress && (
          <span className="muted">
            {job.progress.total > 1 ? `${job.progress.done}/${job.progress.total} · ` : ''}
            {job.progress.message}
          </span>
        )}
        <span className="grow" />
        <a href={`/api/jobs/${job.id}/log`} target="_blank" rel="noreferrer">Log đầy đủ</a>
        {running && (
          <button className="danger" onClick={() => void api(`/api/jobs/${job.id}/cancel`, { method: 'POST' })}>
            Hủy
          </button>
        )}
      </div>
      {job.error && <div className="error">{job.error}</div>}
      {!compact && job.logTail.length > 0 && <pre ref={logRef}>{job.logTail.join('\n')}</pre>}
    </div>
  )
}

/** Job gần nhất của một loại; tự làm mới khi job còn chạy. */
export function useLatestJob(kind: string) {
  const [job, setJob] = useState<Job | null>(null)
  const reload = () => void api<Job[]>(`/api/jobs?kind=${kind}&limit=1`).then((l) => setJob(l[0] ?? null))
  useEffect(reload, [kind])
  return { job, setJob, reload }
}
