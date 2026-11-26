import type { Usage } from '@agent-evals/contracts'

export interface PiToolCall {
  id: string
  name: string
  args: unknown
  argsText: string
  isError?: boolean
  durationMs?: number
  resultText?: string
}

export interface PiTrace {
  sessionId?: string
  provider?: string
  model?: string
  /** Skill Pi đưa vào system prompt: tên → đường dẫn SKILL.md. */
  availableSkills: Record<string, string>
  toolCalls: PiToolCall[]
  turns: number
  usage: Usage
  /** Tổng thời gian model trả lời (ms), từ `durationMs` của message assistant. */
  modelDurationMs: number
  finalText: string
  stopReason?: string
  errorMessage?: string
  retries: number
  compactions: number
  settled: boolean
  aborted: boolean
  warnings: string[]
}

type Json = Record<string, unknown>

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((c): c is Json => isObj(c) && c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text as string)
    .join('')
}

/** Đọc `<skill><name>…</name>…<location>…</location></skill>` trong phần skills của system prompt. */
function parseSkillsSection(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /<skill>\s*<name>([^<]+)<\/name>[\s\S]*?<location>([^<]+)<\/location>\s*<\/skill>/g
  for (const m of text.matchAll(re)) out[m[1]!.trim()] = m[2]!.trim()
  return out
}

/** Tách JSONL theo LF như chuẩn của Pi (không tách theo U+2028/U+2029). */
export function splitJsonl(text: string): string[] {
  return text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l)).filter((l) => l.trim() !== '')
}

export function parsePiEvents(jsonl: string): PiTrace {
  const trace: PiTrace = {
    availableSkills: {},
    toolCalls: [],
    turns: 0,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, costUsd: 0 },
    modelDurationMs: 0,
    finalText: '',
    retries: 0,
    compactions: 0,
    settled: false,
    aborted: false,
    warnings: [],
  }
  const byId = new Map<string, PiToolCall>()
  let badLines = 0

  for (const line of splitJsonl(jsonl)) {
    let e: Json
    try {
      const parsed: unknown = JSON.parse(line)
      if (!isObj(parsed)) throw new Error('not an object')
      e = parsed
    } catch {
      badLines++
      continue
    }
    switch (e.type) {
      case 'session':
        if (typeof e.id === 'string') trace.sessionId = e.id
        break
      case 'turn_start':
        trace.turns++
        break
      case 'message_end': {
        const m = isObj(e.message) ? e.message : {}
        if (m.role === 'system' && isObj(m.sections)) {
          const skills = m.sections.skills
          if (typeof skills === 'string') Object.assign(trace.availableSkills, parseSkillsSection(skills))
        } else if (m.role === 'system' && typeof m.content === 'string' && m.content.includes('<available_skills>')) {
          Object.assign(trace.availableSkills, parseSkillsSection(m.content))
        }
        if (m.role === 'assistant') {
          const u = isObj(m.usage) ? m.usage : {}
          trace.usage.input += num(u.input)
          trace.usage.output += num(u.output)
          trace.usage.cacheRead += num(u.cacheRead)
          trace.usage.cacheWrite += num(u.cacheWrite)
          trace.usage.totalTokens += num(u.totalTokens)
          trace.usage.costUsd += isObj(u.cost) ? num(u.cost.total) : 0
          trace.modelDurationMs += num(m.durationMs)
          if (typeof m.provider === 'string') trace.provider = m.provider
          if (typeof m.model === 'string') trace.model = m.model
          if (typeof m.stopReason === 'string') trace.stopReason = m.stopReason
          if (typeof m.errorMessage === 'string') trace.errorMessage = m.errorMessage
          else if (m.stopReason !== 'error') delete trace.errorMessage
          const t = textOf(m.content)
          if (t.trim()) trace.finalText = t
        }
        break
      }
      case 'tool_execution_start': {
        const id = String(e.toolCallId ?? `call-${trace.toolCalls.length}`)
        const call: PiToolCall = { id, name: String(e.toolName ?? 'unknown'), args: e.args, argsText: JSON.stringify(e.args ?? {}) }
        byId.set(id, call)
        trace.toolCalls.push(call)
        break
      }
      case 'tool_execution_end': {
        const call = byId.get(String(e.toolCallId))
        if (!call) break
        call.isError = e.isError === true
        if (typeof e.durationMs === 'number') call.durationMs = e.durationMs
        const r = isObj(e.result) ? e.result : {}
        call.resultText = textOf(r.content).slice(0, 2000)
        break
      }
      case 'auto_retry_start':
        trace.retries++
        break
      case 'compaction_end':
        if (e.aborted !== true) trace.compactions++
        break
      case 'agent_settled':
        trace.settled = true
        trace.aborted = e.aborted === true
        break
      default:
        break
    }
  }

  if (badLines) trace.warnings.push(`Bỏ qua ${badLines} dòng JSON hỏng`)
  if (!trace.settled) trace.warnings.push('Stream kết thúc trước agent_settled (bị cắt hoặc timeout)')
  return trace
}
