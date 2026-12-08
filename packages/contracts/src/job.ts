import { z } from 'zod'

export const jobKind = z.enum(['suite-gen', 'prompt-gen', 'steps-extract', 'image-build', 'verify', 'run', 'claude-eval', 'summary'])
export type JobKind = z.infer<typeof jobKind>

export const jobStatus = z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled'])
export type JobStatus = z.infer<typeof jobStatus>

export const job = z.object({
  id: z.string(),
  kind: jobKind,
  title: z.string(),
  status: jobStatus,
  progress: z
    .object({
      done: z.number(),
      total: z.number(),
      message: z.string(),
      /** Đang chờ (nghỉ giữa test hoặc chờ thử lại) đến thời điểm này (ISO) và lý do. */
      wait: z.object({ until: z.string(), reason: z.string() }).optional(),
    })
    .nullable(),
  logTail: z.array(z.string()),
  result: z.unknown().optional(),
  error: z.string().optional(),
  createdAt: z.string(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
})
export type Job = z.infer<typeof job>
