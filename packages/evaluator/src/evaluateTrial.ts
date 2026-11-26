import type { Budget, GeneratedPrompt, ProcessSpec, TestCase, TrialResult, TrialStatus } from '@agent-evals/contracts'
import { efficiencyScore } from './efficiency.ts'
import { parsePiEvents } from './parsePiEvents.ts'
import { scoreProcess } from './process.ts'
import { evaluateSuccess, type ExternalCheck } from './success.ts'
import { detectTrigger } from './trigger.ts'

export interface EvaluateTrialInput {
  trialId: string
  runId: string
  suite: string
  repeat: number
  skill: string
  prompt: GeneratedPrompt
  testCase: TestCase
  /** Bước kỳ vọng: `expect.process` của case nếu có, ngược lại bước trích từ SKILL.md. */
  processSpec: ProcessSpec | null
  eventsJsonl: string
  external: ExternalCheck[]
  /** Trạng thái phía runner (container, timeout). */
  status: TrialStatus
  error?: string
  wallMs: number
  defaultBudget: Budget
}

const ARGS_SUMMARY_MAX = 300

export function evaluateTrial(input: EvaluateTrialInput): TrialResult {
  const trace = parsePiEvents(input.eventsJsonl)
  let status = input.status
  let error = input.error
  if (status === 'ok' && trace.stopReason === 'error') {
    status = 'error'
    error = `Provider lỗi: ${trace.errorMessage ?? 'không rõ'}`.slice(0, 1000)
  }

  const trigger = detectTrigger(trace, input.skill, input.prompt.text)
  const calls = trace.toolCalls
  const processSpec = input.testCase.expect.process ?? input.processSpec
  const proc = processSpec ? scoreProcess(calls, processSpec) : null
  const succ = evaluateSuccess(input.testCase.expect.success, input.external, trace.finalText)
  const success = status === 'ok' ? succ.success : succ.success === null ? null : false
  const budget = { ...input.defaultBudget, ...input.testCase.budget }
  const efficiency =
    status === 'ok'
      ? efficiencyScore({ totalTokens: trace.usage.totalTokens, costUsd: trace.usage.costUsd, durationMs: input.wallMs, toolCalls: calls.length }, budget)
      : null

  return {
    trialId: input.trialId,
    runId: input.runId,
    suite: input.suite,
    promptId: input.prompt.id,
    repeat: input.repeat,
    category: input.prompt.category,
    prompt: input.prompt.text,
    expectTrigger: input.prompt.expectTrigger,
    status,
    ...(trace.model ? { model: `${trace.provider ?? '?'}/${trace.model}` } : {}),
    ...(error ? { error } : {}),
    triggered: trigger.triggered,
    skillUsed: trigger.skillUsed,
    ...(trigger.evidence ? { triggerEvidence: trigger.evidence } : {}),
    ...(trigger.latency !== undefined ? { triggerLatency: trigger.latency } : {}),
    steps: calls.map((c, index) => ({
      index,
      tool: c.name,
      argsSummary: c.argsText.length > ARGS_SUMMARY_MAX ? `${c.argsText.slice(0, ARGS_SUMMARY_MAX)}…` : c.argsText,
      ...(c.isError !== undefined ? { isError: c.isError } : {}),
      ...(c.durationMs !== undefined ? { durationMs: c.durationMs } : {}),
    })),
    process: proc,
    successChecks: succ.results,
    success,
    efficiency,
    usage: trace.usage,
    durationMs: input.wallMs,
    turns: trace.turns,
    toolCalls: calls.length,
    toolErrors: calls.filter((c) => c.isError).length,
    retries: trace.retries,
    compactions: trace.compactions,
    finalText: trace.finalText.slice(0, 4000),
    parseWarnings: trace.warnings,
  }
}
