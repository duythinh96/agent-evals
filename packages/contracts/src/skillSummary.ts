import { z } from 'zod'
import { agentCli } from './common.ts'

export const summaryVerdict = z.enum(['good', 'acceptable', 'needs_work', 'insufficient_data'])
export type SummaryVerdict = z.infer<typeof summaryVerdict>

const finding = z.object({
  text: z.string().min(1),
  /** Dẫn chứng: tên case, trial, tiêu chí hoặc dòng trong SKILL.md. */
  evidence: z.array(z.string()).default([]),
})
export type SummaryFinding = z.infer<typeof finding>

export const confidence = z.enum(['high', 'medium', 'low'])

const lowScoreItem = z.object({
  criterion: z.string().min(1),
  cause: z.string().min(1),
  evidence: z.array(z.string()).default([]),
  /** Phải là chuỗi có thật trong SKILL.md; server bỏ nếu không khớp. */
  skillMdQuote: z.string().optional(),
  suggestedRewrite: z.string().optional(),
  confidence,
})
export type LowScoreItem = z.infer<typeof lowScoreItem>

/** Phần agent CLI phải trả về. */
export const skillSummary = z.object({
  verdict: summaryVerdict,
  headline: z.string().min(1),
  scoreExplanation: z.string().min(1),
  strengths: z.array(finding).default([]),
  weaknesses: z.array(finding).default([]),
  gaps: z.array(finding).default([]),
  lowScoreAnalysis: z.array(lowScoreItem).default([]),
  /** Nguồn nào có/thiếu (Pi, Claude eval), cảnh báo lỗi hạ tầng. */
  sourceNotes: z.array(z.string()).default([]),
})
export type SkillSummaryPayload = z.infer<typeof skillSummary>

export const summaryStatus = z.enum(['queued', 'running', 'succeeded', 'failed'])
export type SummaryStatus = z.infer<typeof summaryStatus>

/** Bản ghi summary đã lưu cho một run. */
export const skillSummaryRecord = z.object({
  id: z.string(),
  skill: z.string(),
  runId: z.string(),
  status: summaryStatus,
  generator: agentCli.nullable(),
  summary: skillSummary.nullable(),
  error: z.string().optional(),
  /** Cảnh báo của server (ví dụ bỏ trích dẫn không khớp SKILL.md). */
  warnings: z.array(z.string()).default([]),
  createdAt: z.string(),
})
export type SkillSummaryRecord = z.infer<typeof skillSummaryRecord>
