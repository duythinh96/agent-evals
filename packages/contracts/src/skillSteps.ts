import { z } from 'zod'
import { processSpec } from './testCase.ts'

/** Bước process trích từ SKILL.md, cache theo hash nội dung skill. */
export const skillSteps = processSpec.extend({
  skill: z.string(),
  skillHash: z.string(),
  source: z.enum(['parsed', 'claude', 'codex', 'manual']),
  extractedAt: z.string(),
  notes: z.string().optional(),
})
export type SkillSteps = z.infer<typeof skillSteps>

/** Phần agent CLI phải trả về khi trích bước. */
export const extractedSteps = processSpec.extend({ notes: z.string().optional() })
export type ExtractedSteps = z.infer<typeof extractedSteps>
