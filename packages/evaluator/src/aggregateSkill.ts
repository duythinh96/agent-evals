import type { RunReport, RunTotals, Scores, TrialResult } from '@agent-evals/contracts'
import { scoreRun, type RunScoring } from './scoreRun.ts'

export interface SkillSummary {
  skill: string
  runs: number
  latest: RunReport | null
  /** Điểm gộp toàn bộ trial của mọi run đã xong. */
  pooled: RunScoring | null
  trend: { runId: string; createdAt: string; overall: number | null; grade: Scores['grade']; skillHash: string | null; model: string | null }[]
  totals: RunTotals
}

/** `runs` sắp xếp bất kỳ; `trials` là trial của các run đó. */
export function aggregateSkill(skill: string, runs: RunReport[], trials: TrialResult[]): SkillSummary {
  const done = runs.filter((r) => r.status === 'succeeded' && r.scores).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const doneIds = new Set(done.map((r) => r.id))
  const pooledTrials = trials.filter((t) => doneIds.has(t.runId))
  const pooled = pooledTrials.length ? scoreRun(pooledTrials) : null
  return {
    skill,
    runs: runs.length,
    latest: done.at(-1) ?? null,
    pooled,
    trend: done.map((r) => ({
      runId: r.id,
      createdAt: r.createdAt,
      overall: r.scores?.overall ?? null,
      grade: r.scores?.grade ?? null,
      skillHash: r.env?.skillHash ?? null,
      model: r.env?.model ?? null,
    })),
    totals: pooled?.totals ?? { trials: 0, errors: 0, costUsd: 0, tokens: 0, durationMs: 0 },
  }
}
