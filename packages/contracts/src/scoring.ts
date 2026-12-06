import { z } from 'zod'
import type { Criterion } from './promptCategory.ts'

/** Trọng số theo yêu cầu promo: tổng 100. */
export const WEIGHTS: Record<Criterion, number> = {
  success: 35,
  process: 25,
  trigger: 20,
  robustness: 10,
  efficiency: 10,
}

export const CRITERIA: Criterion[] = ['success', 'process', 'trigger', 'robustness', 'efficiency']

export const grade = z.enum(['A', 'B', 'C', 'D', 'F'])
export type Grade = z.infer<typeof grade>

/** Xếp loại trên điểm đã làm tròn 1 chữ số. */
export function gradeFor(score: number): Grade {
  const s = Math.round(score * 10) / 10
  if (s >= 90) return 'A'
  if (s >= 80) return 'B'
  if (s >= 70) return 'C'
  if (s >= 60) return 'D'
  return 'F'
}

export const criterionScore = z.object({
  score: z.number(),
  n: z.number().int(),
  ci: z.tuple([z.number(), z.number()]).optional(),
  detail: z.string().optional(),
})
export type CriterionScore = z.infer<typeof criterionScore>

export const scores = z.object({
  criteria: z.object({
    success: criterionScore.nullable(),
    process: criterionScore.nullable(),
    trigger: criterionScore.nullable(),
    robustness: criterionScore.nullable(),
    efficiency: criterionScore.nullable(),
  }),
  overall: z.number().nullable(),
  grade: grade.nullable(),
  triggerRate: z.number().nullable(),
  falsePositiveRate: z.number().nullable(),
  successRate: z.number().nullable(),
  consistency: z.number().nullable(),
})
export type Scores = z.infer<typeof scores>
