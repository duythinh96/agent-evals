import { evalRecord, skillSummaryRecord, type EvalRecord, type EvalSource, type SkillSummaryRecord } from '@agent-evals/contracts'
import type { Db } from './open.ts'

/** Bảng record chung của các nguồn đánh giá và summary đã lưu. */
export class EvalRepo {
  constructor(private db: Db) {}

  /** Thay toàn bộ record của một nguồn trong run (chạy lại không để lại dòng cũ). */
  replaceRecords(runId: string, source: EvalSource, records: EvalRecord[]): void {
    this.db.exec('BEGIN')
    try {
      this.db.prepare('DELETE FROM eval_records WHERE run_id = ? AND source = ?').run(runId, source)
      const ins = this.db.prepare('INSERT INTO eval_records (run_id, source, case_id, data, created_at) VALUES (?, ?, ?, ?, ?)')
      for (const r of records) {
        const v = evalRecord.parse(r)
        ins.run(runId, v.source, v.case, JSON.stringify(v), v.createdAt)
      }
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  records(runId: string): EvalRecord[] {
    const rows = this.db.prepare('SELECT data FROM eval_records WHERE run_id = ? ORDER BY source, case_id').all(runId) as { data: string }[]
    return rows.map((r) => evalRecord.parse(JSON.parse(r.data)))
  }

  saveSummary(s: SkillSummaryRecord): SkillSummaryRecord {
    const v = skillSummaryRecord.parse(s)
    this.db
      .prepare('INSERT INTO skill_summaries (id, run_id, skill, data, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data')
      .run(v.id, v.runId, v.skill, JSON.stringify(v), v.createdAt)
    return v
  }

  getSummary(id: string): SkillSummaryRecord | null {
    const r = this.db.prepare('SELECT data FROM skill_summaries WHERE id = ?').get(id) as { data: string } | undefined
    return r ? skillSummaryRecord.parse(JSON.parse(r.data)) : null
  }

  /** Summary mới nhất của một run. */
  latestSummaryForRun(runId: string): SkillSummaryRecord | null {
    const r = this.db.prepare('SELECT data FROM skill_summaries WHERE run_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(runId) as { data: string } | undefined
    return r ? skillSummaryRecord.parse(JSON.parse(r.data)) : null
  }

  /** Summary mới nhất của run gần nhất có summary thành công của skill. */
  latestSummaryForSkill(skill: string): SkillSummaryRecord | null {
    const rows = this.db.prepare('SELECT data FROM skill_summaries WHERE skill = ? ORDER BY created_at DESC, rowid DESC LIMIT 20').all(skill) as { data: string }[]
    const all = rows.map((r) => skillSummaryRecord.parse(JSON.parse(r.data)))
    return all.find((s) => s.status === 'succeeded') ?? all[0] ?? null
  }

  /** Server khởi động lại: summary đang tạo dở không thể tiếp tục. */
  failInterruptedSummaries(): number {
    const rows = this.db.prepare('SELECT data FROM skill_summaries').all() as { data: string }[]
    let n = 0
    for (const r of rows) {
      const s = skillSummaryRecord.parse(JSON.parse(r.data))
      if (s.status === 'queued' || s.status === 'running') {
        this.saveSummary({ ...s, status: 'failed', error: 'Server khởi động lại khi đang tạo summary', createdAt: s.createdAt })
        n++
      }
    }
    return n
  }
}
