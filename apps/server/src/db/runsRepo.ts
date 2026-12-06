import { promptSet, runReport, trialResult, type PromptSet, type RunReport, type TrialResult } from '@agent-evals/contracts'
import type { Db } from './open.ts'

/** Lưu run, trial, prompt set dạng cột JSON theo schema contracts. */
export class RunsRepo {
  constructor(private db: Db) {}

  saveRun(r: RunReport): void {
    const v = runReport.parse(r)
    this.db
      .prepare(
        `INSERT INTO runs (id, batch_id, skill, status, data, created_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data`,
      )
      .run(v.id, v.batchId, v.skill, v.status, JSON.stringify(v), v.createdAt)
  }

  getRun(id: string): RunReport | null {
    const r = this.db.prepare('SELECT data FROM runs WHERE id = ?').get(id) as { data: string } | undefined
    return r ? runReport.parse(JSON.parse(r.data)) : null
  }

  /** `limit: null` lấy toàn bộ lịch sử (dùng cho tổng hợp report). */
  listRuns(opts: { skill?: string; limit?: number | null; active?: boolean } = {}): RunReport[] {
    const limit = opts.limit === undefined ? 100 : opts.limit
    const where: string[] = []
    const args: (string | number)[] = []
    if (opts.skill) {
      where.push('skill = ?')
      args.push(opts.skill)
    }
    if (opts.active) where.push(`status IN ('queued', 'running')`)
    const sql = `SELECT data FROM runs${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC${limit === null ? '' : ' LIMIT ?'}`
    const rows = this.db.prepare(sql).all(...args, ...(limit === null ? [] : [limit])) as { data: string }[]
    return rows.map((r) => runReport.parse(JSON.parse(r.data)))
  }

  /** Run còn queued/running khi server dừng không thể tiếp tục. */
  failInterruptedRuns(now: string): number {
    const stuck = this.listRuns({ active: true, limit: null })
    for (const r of stuck) this.saveRun({ ...r, status: 'failed', error: 'Server khởi động lại khi run đang chạy', finishedAt: now })
    return stuck.length
  }

  skills(): string[] {
    return (this.db.prepare('SELECT DISTINCT skill FROM runs ORDER BY skill').all() as { skill: string }[]).map((r) => r.skill)
  }

  deleteRun(id: string): void {
    this.db.prepare('DELETE FROM runs WHERE id = ?').run(id)
  }

  saveTrial(runId: string, skill: string, t: TrialResult): void {
    const v = trialResult.parse(t)
    this.db
      .prepare('INSERT INTO trials (id, run_id, skill, data, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(run_id, id) DO UPDATE SET data = excluded.data')
      .run(v.trialId, runId, skill, JSON.stringify(v), new Date().toISOString())
  }

  trials(runId: string): TrialResult[] {
    const rows = this.db.prepare('SELECT data FROM trials WHERE run_id = ? ORDER BY created_at').all(runId) as { data: string }[]
    return rows.map((r) => trialResult.parse(JSON.parse(r.data)))
  }

  trialsBySkill(skill: string): TrialResult[] {
    const rows = this.db.prepare('SELECT data FROM trials WHERE skill = ?').all(skill) as { data: string }[]
    return rows.map((r) => trialResult.parse(JSON.parse(r.data)))
  }

  getTrial(runId: string, trialId: string): TrialResult | null {
    const r = this.db.prepare('SELECT data FROM trials WHERE run_id = ? AND id = ?').get(runId, trialId) as { data: string } | undefined
    return r ? trialResult.parse(JSON.parse(r.data)) : null
  }

  savePromptSet(runId: string, s: PromptSet): void {
    this.db
      .prepare('INSERT INTO prompt_sets (run_id, suite, data) VALUES (?, ?, ?) ON CONFLICT(run_id, suite) DO UPDATE SET data = excluded.data')
      .run(runId, s.suite, JSON.stringify(promptSet.parse(s)))
  }

  promptSets(runId: string): PromptSet[] {
    const rows = this.db.prepare('SELECT data FROM prompt_sets WHERE run_id = ? ORDER BY suite').all(runId) as { data: string }[]
    return rows.map((r) => promptSet.parse(JSON.parse(r.data)))
  }
}
