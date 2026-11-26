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

  listRuns(opts: { skill?: string; limit?: number } = {}): RunReport[] {
    const limit = opts.limit ?? 100
    const rows = (
      opts.skill
        ? this.db.prepare('SELECT data FROM runs WHERE skill = ? ORDER BY created_at DESC LIMIT ?').all(opts.skill, limit)
        : this.db.prepare('SELECT data FROM runs ORDER BY created_at DESC LIMIT ?').all(limit)
    ) as { data: string }[]
    return rows.map((r) => runReport.parse(JSON.parse(r.data)))
  }

  skills(): string[] {
    return (this.db.prepare('SELECT DISTINCT skill FROM runs ORDER BY skill').all() as { skill: string }[]).map((r) => r.skill)
  }

  deleteRun(id: string): void {
    this.db.prepare('DELETE FROM runs WHERE id = ?').run(id)
  }

  saveTrial(skill: string, t: TrialResult): void {
    const v = trialResult.parse(t)
    this.db
      .prepare('INSERT INTO trials (id, run_id, skill, data, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data')
      .run(v.trialId, v.runId, skill, JSON.stringify(v), new Date().toISOString())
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
