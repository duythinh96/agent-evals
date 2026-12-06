import { z } from 'zod'
import { expectTrigger, promptCategory } from './promptCategory.ts'

export const usage = z.object({
  input: z.number().default(0),
  output: z.number().default(0),
  cacheRead: z.number().default(0),
  cacheWrite: z.number().default(0),
  totalTokens: z.number().default(0),
  costUsd: z.number().default(0),
})
export type Usage = z.infer<typeof usage>

export const observedStep = z.object({
  index: z.number().int(),
  tool: z.string(),
  argsSummary: z.string(),
  isError: z.boolean().optional(),
  durationMs: z.number().optional(),
})
export type ObservedStep = z.infer<typeof observedStep>

export const checkResult = z.object({
  name: z.string(),
  ok: z.boolean().nullable(),
  optional: z.boolean().optional(),
  detail: z.string().default(''),
})
export type CheckResult = z.infer<typeof checkResult>

export const trialStatus = z.enum(['ok', 'error', 'timeout', 'cancelled'])
export type TrialStatus = z.infer<typeof trialStatus>

export const trialResult = z.object({
  trialId: z.string(),
  runId: z.string(),
  suite: z.string(),
  promptId: z.string(),
  repeat: z.number().int(),
  category: promptCategory,
  prompt: z.string(),
  expectTrigger,
  status: trialStatus,
  /** provider/model Pi thực sự dùng (từ log). */
  model: z.string().optional(),
  error: z.string().optional(),
  triggered: z.boolean(),
  skillUsed: z.boolean(),
  triggerEvidence: z.object({ toolCallId: z.string(), index: z.number().int(), tool: z.string() }).optional(),
  triggerLatency: z.number().int().optional(),
  steps: z.array(observedStep),
  process: z
    .object({
      score: z.number(),
      matched: z.array(z.string()),
      missing: z.array(z.string()),
      forbiddenHits: z.array(z.string()),
    })
    .nullable(),
  successChecks: z.array(checkResult),
  success: z.boolean().nullable(),
  /** 0–1, null khi không có budget. */
  efficiency: z.number().nullable(),
  usage,
  durationMs: z.number(),
  turns: z.number().int(),
  toolCalls: z.number().int(),
  toolErrors: z.number().int(),
  retries: z.number().int(),
  compactions: z.number().int(),
  finalText: z.string(),
  parseWarnings: z.array(z.string()).default([]),
})
export type TrialResult = z.infer<typeof trialResult>
