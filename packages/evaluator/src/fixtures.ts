/**
 * Dựng JSONL giống `pi -p --mode json` (Pi 1.6.x) cho test. Cấu trúc theo log thật:
 * system message có `sections.skills` liệt kê <location> của SKILL.md.
 */
export interface FakeCall {
  tool: string
  args: Record<string, unknown>
  isError?: boolean
  result?: string
}

export interface FakeRun {
  skills?: Record<string, string>
  calls?: FakeCall[]
  finalText?: string
  usagePerTurn?: { input: number; output: number; cost: number }
  stopReason?: 'stop' | 'error'
  errorMessage?: string
  retries?: number
  settled?: boolean
  junk?: boolean
}

export function fakePiJsonl(run: FakeRun): string {
  const skills = run.skills ?? {}
  const u = run.usagePerTurn ?? { input: 1000, output: 50, cost: 0.001 }
  const usage = { input: u.input, output: u.output, cacheRead: 0, cacheWrite: 0, totalTokens: u.input + u.output, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: u.cost } }
  const skillXml = Object.entries(skills)
    .map(([n, loc]) => `  <skill>\n    <name>${n}</name>\n    <description>d</description>\n    <location>${loc}</location>\n  </skill>`)
    .join('\n')
  const system = { role: 'system', content: '', sections: { preamble: 'You are pi', skills: `<skills>\n<available_skills>\n${skillXml}\n</available_skills>\n</skills>` } }
  const ev: unknown[] = [{ type: 'session', version: 3, id: 'sess-1', cwd: '/workspace' }, { type: 'agent_start' }]
  const assistant = (content: unknown[], stopReason = 'stop', extra: Record<string, unknown> = {}) => ({
    role: 'assistant', content, provider: 'p', model: 'm', usage, stopReason, durationMs: 100, ...extra,
  })
  const calls = run.calls ?? []
  calls.forEach((c, i) => {
    ev.push({ type: 'turn_start' })
    if (i === 0) ev.push({ type: 'message_end', message: system })
    const id = `call_${i}`
    const msg = assistant([{ type: 'toolCall', id, name: c.tool, arguments: c.args }], 'toolUse')
    ev.push({ type: 'message_end', message: msg })
    ev.push({ type: 'tool_execution_start', toolCallId: id, toolName: c.tool, args: c.args })
    ev.push({ type: 'tool_execution_update', toolCallId: id, toolName: c.tool, args: c.args, partialResult: { content: [] } })
    ev.push({ type: 'tool_execution_end', toolCallId: id, toolName: c.tool, result: { content: [{ type: 'text', text: c.result ?? 'ok' }] }, isError: c.isError ?? false, durationMs: 5 })
    ev.push({ type: 'turn_end', message: msg, toolResults: [] })
  })
  for (let r = 0; r < (run.retries ?? 0); r++) ev.push({ type: 'auto_retry_start', attempt: r + 1, maxAttempts: 3, delayMs: 1, errorMessage: '529' })
  ev.push({ type: 'turn_start' })
  if (calls.length === 0) ev.push({ type: 'message_end', message: system })
  const final =
    run.stopReason === 'error'
      ? assistant([], 'error', { errorMessage: run.errorMessage ?? 'boom' })
      : assistant([{ type: 'text', text: run.finalText ?? 'Done.' }])
  ev.push({ type: 'message_update', usage, assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: 'Do' } })
  ev.push({ type: 'message_end', message: final })
  ev.push({ type: 'turn_end', message: final, toolResults: [] })
  ev.push({ type: 'agent_end', messages: [], willRetry: false })
  if (run.settled !== false) ev.push({ type: 'agent_settled', aborted: false })
  const lines = ev.map((e) => JSON.stringify(e))
  if (run.junk) lines.splice(2, 0, '{not json')
  return lines.join('\n') + '\n'
}
