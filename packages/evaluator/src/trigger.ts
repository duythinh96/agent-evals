import type { PiTrace } from './parsePiEvents.ts'

export interface TriggerResult {
  triggered: boolean
  skillUsed: boolean
  evidence?: { toolCallId: string; index: number; tool: string }
  /** Số tool call trước lần nạp skill. */
  latency?: number
}

const READERS = new Set(['cat', 'head', 'tail', 'less', 'more', 'bat', 'nl', 'sed', 'awk', 'grep', 'rg', 'view'])

/** Lệnh bash chỉ tính là nạp skill khi một lệnh đọc nhận đúng tệp SKILL.md làm đối số. */
function bashReads(cmd: string, location: string | undefined, suffix: string): boolean {
  for (const segment of cmd.split(/&&|\|\||;|\||\n/)) {
    const tokens = (segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((t) => t.replace(/^["']|["']$/g, ''))
    if (!tokens.length || !READERS.has(tokens[0]!.split('/').pop()!)) continue
    if (tokens.slice(1).some((t) => t === location || t.endsWith(suffix) || t === `${skillDirOf(suffix)}/SKILL.md`)) return true
  }
  return false
}
const skillDirOf = (suffix: string) => suffix.slice(1, -'/SKILL.md'.length)

function readsSkill(call: { name: string; args: unknown; argsText: string }, location: string | undefined, skill: string): boolean {
  const suffix = `/${skill}/SKILL.md`
  if (call.name === 'read') {
    const path = (call.args as { path?: unknown } | undefined)?.path
    if (typeof path !== 'string') return false
    return path === location || path.endsWith(suffix) || path === `${skill}/SKILL.md`
  }
  if (call.name === 'bash') {
    const cmd = (call.args as { command?: unknown } | undefined)?.command
    if (typeof cmd !== 'string') return false
    return bashReads(cmd, location, suffix)
  }
  return false
}

/**
 * Skill được nạp khi model đọc đúng SKILL.md của nó (đường dẫn lấy từ system prompt của Pi),
 * hoặc prompt gọi thẳng `/skill:<name>`. "Đã dùng" khi sau đó còn tool call khác.
 */
export function detectTrigger(trace: PiTrace, skill: string, prompt: string): TriggerResult {
  const location = trace.availableSkills[skill]
  const idx = trace.toolCalls.findIndex((c) => readsSkill(c, location, skill))
  if (idx >= 0) {
    const call = trace.toolCalls[idx]!
    return {
      triggered: true,
      skillUsed: trace.toolCalls.length > idx + 1,
      evidence: { toolCallId: call.id, index: idx, tool: call.name },
      latency: idx,
    }
  }
  if (prompt.trimStart().split(/\s/, 1)[0] === `/skill:${skill}`) {
    return { triggered: true, skillUsed: trace.toolCalls.length > 0, latency: 0 }
  }
  return { triggered: false, skillUsed: false }
}
