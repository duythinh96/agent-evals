import { z } from 'zod'
import { testCase } from './testCase.ts'
import { generatedPrompts } from './promptSet.ts'
import { extractedSteps } from './skillSteps.ts'

export * from './common.ts'
export * from './promptCategory.ts'
export * from './testCase.ts'
export * from './skillSteps.ts'
export * from './promptSet.ts'
export * from './trialResult.ts'
export * from './scoring.ts'
export * from './runReport.ts'
export * from './piSettings.ts'
export * from './job.ts'

/** JSON Schema đưa cho agent CLI (prompt hoặc `codex --output-schema`). */
export const jsonSchemas = {
  testCase: () => z.toJSONSchema(testCase, { io: 'input' }),
  generatedPrompts: () => z.toJSONSchema(generatedPrompts, { io: 'input' }),
  extractedSteps: () => z.toJSONSchema(extractedSteps, { io: 'input' }),
}
