import { z } from 'zod'
import { testCase } from './testCase.ts'
import { generatedPrompts, promptSet } from './promptSet.ts'
import { extractedSteps } from './skillSteps.ts'
import { skillSummary } from './skillSummary.ts'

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
export * from './evalRecord.ts'
export * from './skillSummary.ts'

/** JSON Schema đưa cho agent CLI (prompt hoặc `codex --output-schema`). */
export const jsonSchemas = {
  testCase: () => z.toJSONSchema(testCase, { io: 'input' }),
  generatedPrompts: () => z.toJSONSchema(generatedPrompts, { io: 'input' }),
  /** Bản ghi prompt set đã lưu (có suite, generator, id); khác payload CLI `generatedPrompts`. */
  promptSet: () => z.toJSONSchema(promptSet, { io: 'input' }),
  extractedSteps: () => z.toJSONSchema(extractedSteps, { io: 'input' }),
  skillSummary: () => z.toJSONSchema(skillSummary, { io: 'input' }),
}
