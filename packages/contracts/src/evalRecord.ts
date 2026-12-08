import { z } from 'zod'

/** Nguồn đánh giá: test thực tế bằng Pi trong Docker hoặc `claude plugin eval`. */
export const evalSource = z.enum(['pi', 'claude-eval'])
export type EvalSource = z.infer<typeof evalSource>

export const evalRecordDetail = z.object({
  /** Lý do trượt hoặc ghi chú ngắn của từng grader/check. */
  reasons: z.array(z.string()).default([]),
  /** Prompt đã chạy (Pi: các prompt sinh; Claude eval: prompt của case). */
  prompts: z.array(z.string()).default([]),
  costUsd: z.number().optional(),
  turns: z.number().optional(),
  /** Chỉ Pi: số trial chấm được / tổng số trial. */
  scoredTrials: z.number().int().optional(),
  totalTrials: z.number().int().optional(),
})
export type EvalRecordDetail = z.infer<typeof evalRecordDetail>

/** Một dòng của bảng record chung: (run, nguồn, case). */
export const evalRecord = z.object({
  runId: z.string(),
  skill: z.string(),
  source: evalSource,
  case: z.string(),
  /** null = không đủ dữ liệu (toàn lỗi hạ tầng). */
  passed: z.boolean().nullable(),
  /** 0–1. Pi: tỉ lệ trial đạt Success; Claude eval: điểm có skill. */
  score: z.number().min(0).max(1).nullable(),
  /** Chỉ Claude eval: điểm khi tắt skill và chênh lệch (score − scoreWithout). */
  scoreWithout: z.number().min(0).max(1).nullable().default(null),
  delta: z.number().nullable().default(null),
  runs: z.number().int().min(0),
  detail: evalRecordDetail,
  createdAt: z.string(),
})
export type EvalRecord = z.infer<typeof evalRecord>

/** Cấu hình Claude eval trong một run; mặc định tắt vì tốn tiền. */
export const claudeEvalConfig = z.object({
  enabled: z.boolean().default(false),
  runs: z.number().int().min(1).max(5).default(1),
  /** Trần chi phí truyền cho `--max-cost-usd`. */
  maxCostUsd: z.number().positive().max(50).default(1),
  model: z.string().optional(),
})
export type ClaudeEvalConfig = z.infer<typeof claudeEvalConfig>
