import { appendFileSync, writeFileSync } from 'node:fs'
import { runProcess } from '@agent-evals/runner'
import { forClaude } from './schema.ts'
import { short, type AgentCliAdapter, type AgentEvent, type AgentRunOptions, type AgentRunResult } from './types.ts'

type Json = Record<string, unknown>

/** Đọc một dòng `claude -p --output-format stream-json`. */
export function parseClaudeLine(line: string): { events: AgentEvent[]; result?: { text: string; isError: boolean; structured?: unknown } } {
  let e: Json
  try {
    e = JSON.parse(line) as Json
  } catch {
    return { events: [] }
  }
  if (e.type === 'assistant') {
    const content = ((e.message as Json | undefined)?.content as Json[] | undefined) ?? []
    const events: AgentEvent[] = []
    for (const c of content) {
      if (c.type === 'text' && typeof c.text === 'string' && c.text.trim()) events.push({ kind: 'text', text: short(c.text) })
      if (c.type === 'tool_use') {
        const input = (c.input ?? {}) as Json
        const target = input.file_path ?? input.path ?? input.pattern ?? input.command ?? ''
        events.push({ kind: 'tool', text: `${String(c.name)} ${short(String(target), 120)}` })
      }
    }
    return { events }
  }
  if (e.type === 'result') {
    const text = typeof e.result === 'string' ? e.result : ''
    return {
      events: [],
      result: { text, isError: e.is_error === true || e.subtype !== 'success', ...(e.structured_output !== undefined ? { structured: e.structured_output } : {}) },
    }
  }
  if (e.type === 'system' && e.subtype === 'init') return { events: [{ kind: 'info', text: `claude model ${String(e.model ?? '?')}` }] }
  return { events: [] }
}

export function claudeArgs(opts: AgentRunOptions): string[] {
  const tools = opts.mode === 'write' ? 'Read,Write,Edit,Glob,Grep' : 'Read,Glob,Grep'
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--tools', tools]
  args.push('--permission-mode', opts.mode === 'write' ? 'acceptEdits' : 'default')
  if (opts.systemPrompt) args.push('--append-system-prompt', opts.systemPrompt)
  if (opts.outputSchema) args.push('--json-schema', JSON.stringify(forClaude(opts.outputSchema)))
  return args
}

export const claudeCli: AgentCliAdapter = {
  name: 'claude',
  async run(opts): Promise<AgentRunResult> {
    if (opts.rawLogFile) writeFileSync(opts.rawLogFile, '')
    let result: { text: string; isError: boolean; structured?: unknown } | undefined
    // Prompt qua stdin để không đụng giới hạn độ dài tham số.
    const r = await runProcess('claude', claudeArgs(opts), {
      cwd: opts.cwd,
      input: opts.prompt,
      timeoutMs: opts.timeoutMs,
      signal: opts.signal,
      onStdoutLine: (line) => {
        if (opts.rawLogFile) appendFileSync(opts.rawLogFile, `${line}\n`)
        const p = parseClaudeLine(line)
        p.events.forEach((ev) => opts.onEvent?.(ev))
        if (p.result) result = p.result
      },
    })
    const ok = r.code === 0 && !!result && !result.isError
    return {
      ok,
      exitCode: r.code,
      finalText: result?.text ?? '',
      ...(result?.structured !== undefined ? { structured: result.structured } : {}),
      ...(ok ? {} : { error: r.timedOut ? 'Hết thời gian' : r.aborted ? 'Đã hủy' : result?.isError ? `claude báo lỗi: ${short(result.text, 400)}` : `claude exit ${r.code}: ${short(r.stderr, 400)}` }),
      timedOut: r.timedOut,
      aborted: r.aborted,
    }
  },
}
