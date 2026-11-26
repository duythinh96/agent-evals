import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runProcess } from '@agent-evals/runner'
import { forCodex } from './schema.ts'
import { short, type AgentCliAdapter, type AgentEvent, type AgentRunOptions, type AgentRunResult } from './types.ts'

type Json = Record<string, unknown>

/** Đọc một dòng `codex exec --json`. */
export function parseCodexLine(line: string): { events: AgentEvent[]; error?: string } {
  let e: Json
  try {
    e = JSON.parse(line) as Json
  } catch {
    return { events: [] }
  }
  const item = (e.item ?? {}) as Json
  if (e.type === 'item.started' && item.type === 'command_execution') return { events: [{ kind: 'tool', text: `shell ${short(String(item.command ?? ''), 120)}` }] }
  if (e.type === 'item.completed') {
    if (item.type === 'agent_message' && typeof item.text === 'string') return { events: [{ kind: 'text', text: short(item.text) }] }
    if (item.type === 'file_change') {
      const changes = (item.changes as Json[] | undefined) ?? []
      return { events: changes.map((c) => ({ kind: 'tool' as const, text: `${String(c.kind ?? 'edit')} ${String(c.path ?? '')}` })) }
    }
    if (item.type === 'error') return { events: [{ kind: 'error', text: short(String(item.message ?? '')) }] }
  }
  if (e.type === 'error' || e.type === 'turn.failed') {
    const msg = String(e.message ?? (e.error as Json | undefined)?.message ?? 'lỗi')
    return { events: [{ kind: 'error', text: short(msg) }], error: msg }
  }
  return { events: [] }
}

export function codexArgs(opts: AgentRunOptions, files: { schema?: string; last: string }): string[] {
  const args = ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '-C', opts.cwd, '-s', opts.mode === 'write' ? 'workspace-write' : 'read-only', '-o', files.last]
  if (files.schema) args.push('--output-schema', files.schema)
  // `-` = đọc prompt từ stdin.
  args.push('-')
  return args
}

export const codexCli: AgentCliAdapter = {
  name: 'codex',
  async run(opts): Promise<AgentRunResult> {
    const tmp = mkdtempSync(join(tmpdir(), 'agent-evals-codex-'))
    const schema = opts.outputSchema
    const files = { last: join(tmp, 'last.txt'), ...(schema ? { schema: join(tmp, 'schema.json') } : {}) }
    if (files.schema && schema) writeFileSync(files.schema, JSON.stringify(forCodex(schema)))
    if (opts.rawLogFile) writeFileSync(opts.rawLogFile, '')
    let error: string | undefined
    try {
      const prompt = opts.systemPrompt ? `${opts.systemPrompt}\n\n---\n\n${opts.prompt}` : opts.prompt
      const r = await runProcess('codex', codexArgs(opts, files), {
        cwd: opts.cwd,
        input: prompt,
        timeoutMs: opts.timeoutMs,
        signal: opts.signal,
        onStdoutLine: (line) => {
          if (opts.rawLogFile) appendFileSync(opts.rawLogFile, `${line}\n`)
          const p = parseCodexLine(line)
          p.events.forEach((ev) => opts.onEvent?.(ev))
          if (p.error) error = p.error
        },
      })
      const finalText = existsSync(files.last) ? readFileSync(files.last, 'utf8') : ''
      const ok = r.code === 0 && !error
      return {
        ok,
        exitCode: r.code,
        finalText,
        ...(ok ? {} : { error: r.timedOut ? 'Hết thời gian' : r.aborted ? 'Đã hủy' : error ? `codex báo lỗi: ${short(error, 400)}` : `codex exit ${r.code}: ${short(r.stderr, 400)}` }),
        timedOut: r.timedOut,
        aborted: r.aborted,
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  },
}
