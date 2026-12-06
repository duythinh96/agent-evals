import type { Job, JobKind, JobStatus } from '@agent-evals/contracts'
import type { Db } from '../db/open.ts'

interface Row {
  id: string
  kind: string
  title: string
  status: string
  progress: string | null
  log_tail: string
  result: string | null
  error: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}

function toJob(r: Row): Job {
  return {
    id: r.id,
    kind: r.kind as JobKind,
    title: r.title,
    status: r.status as JobStatus,
    progress: r.progress ? JSON.parse(r.progress) : null,
    logTail: JSON.parse(r.log_tail),
    ...(r.result ? { result: JSON.parse(r.result) } : {}),
    ...(r.error ? { error: r.error } : {}),
    createdAt: r.created_at,
    ...(r.started_at ? { startedAt: r.started_at } : {}),
    ...(r.finished_at ? { finishedAt: r.finished_at } : {}),
  }
}

export class JobStore {
  constructor(private db: Db) {}

  save(j: Job): void {
    this.db
      .prepare(
        `INSERT INTO jobs (id, kind, title, status, progress, log_tail, result, error, created_at, started_at, finished_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, progress = excluded.progress, log_tail = excluded.log_tail,
           result = excluded.result, error = excluded.error, started_at = excluded.started_at, finished_at = excluded.finished_at`,
      )
      .run(
        j.id,
        j.kind,
        j.title,
        j.status,
        j.progress ? JSON.stringify(j.progress) : null,
        JSON.stringify(j.logTail),
        j.result === undefined ? null : JSON.stringify(j.result),
        j.error ?? null,
        j.createdAt,
        j.startedAt ?? null,
        j.finishedAt ?? null,
      )
  }

  get(id: string): Job | null {
    const r = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as Row | undefined
    return r ? toJob(r) : null
  }

  list(opts: { kind?: JobKind; limit?: number } = {}): Job[] {
    const limit = opts.limit ?? 50
    const rows = opts.kind
      ? (this.db.prepare('SELECT * FROM jobs WHERE kind = ? ORDER BY created_at DESC LIMIT ?').all(opts.kind, limit) as unknown as Row[])
      : (this.db.prepare('SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?').all(limit) as unknown as Row[])
    return rows.map(toJob)
  }

  /** Job còn queued/running khi server dừng không thể tiếp tục. */
  failInterrupted(now: string): number {
    const r = this.db
      .prepare(`UPDATE jobs SET status = 'failed', error = 'Server khởi động lại khi job đang chạy', finished_at = ? WHERE status IN ('queued', 'running')`)
      .run(now)
    return Number(r.changes)
  }

  deleteFinishedBefore(iso: string, keepKinds: string[] = []): string[] {
    const keep = keepKinds.map(() => '?').join(',')
    const where = `finished_at IS NOT NULL AND finished_at < ?${keepKinds.length ? ` AND kind NOT IN (${keep})` : ''}`
    const rows = this.db.prepare(`SELECT id FROM jobs WHERE ${where}`).all(iso, ...keepKinds) as { id: string }[]
    this.db.prepare(`DELETE FROM jobs WHERE ${where}`).run(iso, ...keepKinds)
    return rows.map((r) => r.id)
  }
}
