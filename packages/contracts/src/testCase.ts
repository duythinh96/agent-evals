import { z } from 'zod'
import { regexString, slug } from './common.ts'
import { promptCategory } from './promptCategory.ts'

/** Khớp một tool call quan sát được: `tool` là tên tool (hoặc `*`), `argMatches` là regex trên JSON args. */
export const stepMatcher = z.object({
  tool: z.string().min(1),
  argMatches: regexString.optional(),
})
export type StepMatcher = z.infer<typeof stepMatcher>

export const stepSpec = z.object({
  id: z.string().min(1),
  description: z.string().optional(),
  match: stepMatcher,
  optional: z.boolean().optional(),
})
export type StepSpec = z.infer<typeof stepSpec>

export const processSpec = z.object({
  steps: z.array(stepSpec),
  order: z.enum(['strict', 'partial']).default('strict'),
  forbidden: z.array(stepSpec).default([]),
})
export type ProcessSpec = z.infer<typeof processSpec>

const checkBase = { name: z.string().optional(), optional: z.boolean().optional() }

export const successCheck = z.discriminatedUnion('type', [
  z.object({ type: z.literal('file_exists'), path: z.string().min(1), ...checkBase }),
  z.object({ type: z.literal('file_contains'), path: z.string().min(1), pattern: regexString, ...checkBase }),
  z.object({
    type: z.literal('command'),
    run: z.string().min(1),
    expectExit: z.number().int().default(0),
    ...checkBase,
  }),
  z.object({ type: z.literal('output_matches'), pattern: regexString, negate: z.boolean().optional(), ...checkBase }),
  z.object({ type: z.literal('judge'), rubric: z.string().min(1), ...checkBase }),
])
export type SuccessCheck = z.infer<typeof successCheck>

export const budget = z.object({
  maxTokens: z.number().positive().optional(),
  maxCostUsd: z.number().positive().optional(),
  maxDurationSec: z.number().positive().optional(),
  maxToolCalls: z.number().positive().optional(),
})
export type Budget = z.infer<typeof budget>

export const testCase = z.object({
  schemaVersion: z.literal(1),
  skill: slug,
  case: slug,
  title: z.string().optional(),
  description: z.string().optional(),
  prompt: z.string().min(1, 'prompt là bắt buộc'),
  workspace: z.string().default('workspace'),
  promptGeneration: z
    .object({
      intent: z.string().optional(),
      allowedCategories: z.array(promptCategory).optional(),
      notes: z.string().optional(),
    })
    .optional(),
  expect: z
    .object({
      success: z.array(successCheck).default([]),
      process: processSpec.optional(),
    })
    .default({ success: [] }),
  budget: budget.optional(),
  limits: z.object({ timeoutSec: z.number().int().positive().default(600) }).default({ timeoutSec: 600 }),
})
export type TestCase = z.infer<typeof testCase>

export function suiteId(tc: Pick<TestCase, 'skill' | 'case'>): string {
  return `${tc.skill}-${tc.case}`
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] }

/** Parse index.json và kiểm tra tên thư mục = `${skill}-${case}`. */
export function validateTestCase(json: unknown, folderName?: string): ValidationResult<TestCase> {
  const r = testCase.safeParse(json)
  if (!r.success) return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`) }
  if (folderName !== undefined && folderName !== suiteId(r.data)) {
    return { ok: false, errors: [`Thư mục "${folderName}" phải tên "${suiteId(r.data)}" (skill-case)`] }
  }
  return { ok: true, value: r.data }
}
