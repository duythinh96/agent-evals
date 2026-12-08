import { z } from 'zod'
import { agentCli } from './common.ts'
import { claudeEvalConfig } from './evalRecord.ts'
import { piThinking, rateLimitSec } from './piSettings.ts'
import { promptCategory } from './promptCategory.ts'
import { scores } from './scoring.ts'

export const runConfig = z.object({
  skill: z.string(),
  suites: z.array(z.string()).min(1),
  /** Số prompt sinh cho mỗi loại; 0 hoặc thiếu = bỏ loại đó. */
  categories: z.partialRecord(promptCategory, z.number().int().min(0).max(20)),
  repeats: z.number().int().min(1).max(10).default(1),
  generator: z.enum(['claude', 'codex', 'seed']),
  stepsExtractor: agentCli.optional(),
  model: z.string().optional(),
  concurrency: z.number().int().min(1).max(8).optional(),
  rateLimitSec: rateLimitSec.optional(),
  thinking: piThinking.optional(),
  /** Run nguồn của bộ prompt được dùng lại; thiếu = sinh mới. */
  reusePromptsFrom: z.string().optional(),
  /** Nguồn đánh giá thứ hai (`claude plugin eval`); thiếu = tắt. */
  claudeEval: claudeEvalConfig.optional(),
  /** CLI viết summary sau run; thiếu = `claude`, `off` = không tạo. */
  summaryCli: z.enum(['claude', 'codex', 'off']).optional(),
})
export type RunConfig = z.infer<typeof runConfig>

export const runStatus = z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled'])
export type RunStatus = z.infer<typeof runStatus>

export const runEnv = z.object({
  imageTag: z.string(),
  piVersion: z.string(),
  model: z.string().optional(),
  skillHash: z.string(),
  /** Commit pi-ext thực tế trong image; run cũ thiếu giá trị. */
  piExtCommit: z.string().optional(),
  stepsSource: z.string().optional(),
})
export type RunEnv = z.infer<typeof runEnv>

export const breakdownRow = z.object({
  trials: z.number().int(),
  success: z.number().nullable(),
  triggerOk: z.number().nullable(),
  process: z.number().nullable(),
  costUsd: z.number(),
})
export type BreakdownRow = z.infer<typeof breakdownRow>

export const runTotals = z.object({
  trials: z.number().int(),
  errors: z.number().int(),
  costUsd: z.number(),
  tokens: z.number(),
  durationMs: z.number(),
})
export type RunTotals = z.infer<typeof runTotals>

export const runReport = z.object({
  id: z.string(),
  batchId: z.string(),
  jobId: z.string().optional(),
  skill: z.string(),
  status: runStatus,
  config: runConfig,
  env: runEnv.nullable(),
  scores: scores.nullable(),
  byCategory: z.partialRecord(promptCategory, breakdownRow).default({}),
  bySuite: z.record(z.string(), breakdownRow).default({}),
  totals: runTotals.nullable(),
  error: z.string().optional(),
  createdAt: z.string(),
  finishedAt: z.string().optional(),
})
export type RunReport = z.infer<typeof runReport>
