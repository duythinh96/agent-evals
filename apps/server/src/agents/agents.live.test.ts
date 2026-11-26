import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultAgents, extractJson } from './index.ts'

// Gọi Claude Code và Codex thật (đã đăng nhập trên máy). Tốn ít token.
const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'], additionalProperties: false }

describe.each(['claude', 'codex'] as const)('%s adapter (live)', (name) => {
  it('returns structured JSON in read mode', async () => {
    const events: string[] = []
    const r = await defaultAgents[name].run({
      cwd: mkdtempSync(join(tmpdir(), 'agent-live-')),
      prompt: 'Reply with a JSON object {"answer": "pong"} and nothing else.',
      mode: 'read',
      outputSchema: schema,
      timeoutMs: 180_000,
      onEvent: (e) => events.push(`${e.kind}: ${e.text}`),
    })
    expect(r.error).toBeUndefined()
    expect(r.ok).toBe(true)
    const json = (r.structured ?? extractJson(r.finalText)) as { answer: string }
    expect(json.answer).toBe('pong')
  })
})
