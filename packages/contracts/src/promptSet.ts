import { z } from 'zod'
import { expectTrigger, promptCategory } from './promptCategory.ts'

export const workspaceFile = z.object({
  path: z.string().min(1).refine((p) => !p.startsWith('/') && !p.split('/').includes('..'), 'Đường dẫn phải tương đối, không chứa ..'),
  content: z.string().max(64_000),
})

export const generatedPrompt = z.object({
  id: z.string().min(1),
  category: promptCategory,
  text: z.string().min(1),
  expectTrigger,
  workspaceOverride: z.array(workspaceFile).optional(),
})
export type GeneratedPrompt = z.infer<typeof generatedPrompt>

/** Phần agent CLI phải trả về khi sinh prompt. */
export const generatedPrompts = z.object({
  prompts: z.array(
    z.object({
      category: promptCategory,
      text: z.string().min(1),
      workspaceOverride: z.array(workspaceFile).optional(),
    }),
  ),
})
export type GeneratedPrompts = z.infer<typeof generatedPrompts>

export const promptSet = z.object({
  suite: z.string(),
  generator: z.enum(['claude', 'codex', 'seed', 'reuse']),
  prompts: z.array(generatedPrompt),
  warnings: z.array(z.string()).default([]),
})
export type PromptSet = z.infer<typeof promptSet>
