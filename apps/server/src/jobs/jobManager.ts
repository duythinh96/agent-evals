import { EventEmitter } from 'node:events'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Job, JobKind } from '@agent-evals/contracts'
import type { Db } from '../db/open.ts'
import { JobStore } from './jobStore.ts'

export interface JobContext {
  id: string
  /** Thư mục .tmp/jobs/<id>/ cho tệp tạm và log đầy đủ. */
  dir: string
  signal: AbortSignal
  log(line: string): void
  progress(done: number, total: number, message: string, wait?: { until: string; reason: string }): void
}

export type JobFn = (ctx: JobContext) => Promise<unknown>

const TAIL = 200
const FLUSH_MS = 500

/** Giới hạn job chạy đồng thời theo loại; loại không khai báo không giới hạn. */
export const DEFAULT_LIMITS: Partial<Record<JobKind, number>> = {
  'suite-gen': 2,
  'prompt-gen': 2,
  'steps-extract': 2,
  'image-build': 1,
  verify: 1,
  run: 1,
  // Mỗi tiến trình `claude` dùng chung một rate limit nên không chạy song song.
  'claude-eval': 1,
  summary: 1,
}

interface Entry {
  job: Job
  fn: JobFn
  controller: AbortController
  /** Gọi khi job kết thúc mà `fn` chưa từng chạy (hủy lúc đang chờ). */
  onSkipped: ((status: Job['status'], error: string) => void) | undefined
  flushTimer: NodeJS.Timeout | null
}

/**
 * Chạy job trong process server, tách khỏi request HTTP: đóng tab hay chuyển trang không ảnh hưởng.
 * Trạng thái lưu SQLite, log đầy đủ ở .tmp/jobs/<id>/output.log. Phát sự kiện `update` (Job) cho SSE.
 */
export class JobManager extends EventEmitter {
  private store: JobStore
  private active = new Map<string, Entry>()
  private queue: Entry[] = []

  constructor(
    db: Db,
    private jobsDir: string,
    private limits: Partial<Record<JobKind, number>> = DEFAULT_LIMITS,
  ) {
    super()
    this.setMaxListeners(0)
    this.store = new JobStore(db)
  }

  recover(): number {
    return this.store.failInterrupted(new Date().toISOString())
  }

  get(id: string): Job | null {
    return this.active.get(id)?.job ?? this.queue.find((e) => e.job.id === id)?.job ?? this.store.get(id)
  }

  list(opts: { kind?: JobKind; limit?: number } = {}): Job[] {
    return this.store.list(opts).map((j) => this.active.get(j.id)?.job ?? j)
  }

  logFile(id: string): string {
    return join(this.jobsDir, id, 'output.log')
  }

  start(kind: JobKind, title: string, fn: JobFn, onSkipped?: Entry['onSkipped']): Job {
    const job: Job = { id: randomUUID(), kind, title, status: 'queued', progress: null, logTail: [], createdAt: new Date().toISOString() }
    const entry: Entry = { job, fn, controller: new AbortController(), onSkipped, flushTimer: null }
    mkdirSync(join(this.jobsDir, job.id), { recursive: true })
    writeFileSync(this.logFile(job.id), '')
    this.store.save(job)
    this.queue.push(entry)
    this.emit('update', job)
    this.pump()
    return job
  }

  cancel(id: string): boolean {
    const queued = this.queue.findIndex((e) => e.job.id === id)
    if (queued >= 0) {
      const [e] = this.queue.splice(queued, 1)
      const reason = 'Đã hủy trước khi chạy'
      try {
        e!.onSkipped?.('cancelled', reason)
      } catch {
        // Lỗi đồng bộ trạng thái phụ không được chặn việc kết thúc job.
      }
      this.finish(e!, 'cancelled', undefined, reason)
      return true
    }
    const e = this.active.get(id)
    if (!e) return false
    e.controller.abort()
    return true
  }

  /** Chờ job xong (dùng trong test và khi job lồng nhau). */
  wait(id: string): Promise<Job> {
    return new Promise((resolve) => {
      const check = (j: Job) => {
        if (j.id === id && ['succeeded', 'failed', 'cancelled'].includes(j.status)) {
          this.off('update', check)
          resolve(j)
        }
      }
      this.on('update', check)
      const now = this.get(id)
      if (now) check(now)
    })
  }

  private running(kind: JobKind): number {
    return [...this.active.values()].filter((e) => e.job.kind === kind).length
  }

  private pump(): void {
    for (const e of [...this.queue]) {
      const limit = this.limits[e.job.kind]
      if (limit !== undefined && this.running(e.job.kind) >= limit) continue
      this.queue.splice(this.queue.indexOf(e), 1)
      void this.execute(e)
    }
  }

  private touch(e: Entry): void {
    this.emit('update', e.job)
    if (e.flushTimer) return
    e.flushTimer = setTimeout(() => {
      e.flushTimer = null
      this.store.save(e.job)
    }, FLUSH_MS)
  }

  private async execute(e: Entry): Promise<void> {
    this.active.set(e.job.id, e)
    e.job = { ...e.job, status: 'running', startedAt: new Date().toISOString() }
    this.store.save(e.job)
    this.emit('update', e.job)
    const file = this.logFile(e.job.id)
    const ctx: JobContext = {
      id: e.job.id,
      dir: join(this.jobsDir, e.job.id),
      signal: e.controller.signal,
      log: (line) => {
        appendFileSync(file, line.endsWith('\n') ? line : `${line}\n`)
        e.job = { ...e.job, logTail: [...e.job.logTail, line].slice(-TAIL) }
        this.touch(e)
      },
      progress: (done, total, message, wait) => {
        e.job = { ...e.job, progress: { done, total, message, ...(wait ? { wait } : {}) } }
        this.touch(e)
      },
    }
    try {
      const result = await e.fn(ctx)
      if (e.controller.signal.aborted) this.finish(e, 'cancelled', result, 'Đã hủy')
      else this.finish(e, 'succeeded', result)
    } catch (err) {
      if (e.controller.signal.aborted) this.finish(e, 'cancelled', undefined, 'Đã hủy')
      else this.finish(e, 'failed', undefined, (err as Error).message)
    }
  }

  private finish(e: Entry, status: Job['status'], result: unknown, error?: string): void {
    if (e.flushTimer) clearTimeout(e.flushTimer)
    e.job = {
      ...e.job,
      status,
      ...(result !== undefined ? { result } : {}),
      ...(error ? { error } : {}),
      finishedAt: new Date().toISOString(),
    }
    this.store.save(e.job)
    this.active.delete(e.job.id)
    this.emit('update', e.job)
    this.pump()
  }
}
