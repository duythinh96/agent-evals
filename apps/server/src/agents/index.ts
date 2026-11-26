import type { AgentCli } from '@agent-evals/contracts'
import { claudeCli } from './claudeCli.ts'
import { codexCli } from './codexCli.ts'
import type { AgentCliAdapter } from './types.ts'

export type AgentRegistry = Record<AgentCli, AgentCliAdapter>

export const defaultAgents: AgentRegistry = { claude: claudeCli, codex: codexCli }

/** Lấy JSON từ câu trả lời cuối: bỏ code fence, lấy object ngoài cùng. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const body = (fenced ? fenced[1]! : text).trim()
  try {
    return JSON.parse(body)
  } catch {
    const start = body.indexOf('{')
    const end = body.lastIndexOf('}')
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1))
    throw new Error('Câu trả lời không chứa JSON')
  }
}

export * from './types.ts'
