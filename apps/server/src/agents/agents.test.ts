import { describe, expect, it } from 'vitest'
import { claudeArgs, parseClaudeLine } from './claudeCli.ts'
import { codexArgs, parseCodexLine } from './codexCli.ts'
import { extractJson } from './index.ts'

describe('claude stream-json', () => {
  it('reports tool use and the final result', () => {
    const tool = parseClaudeLine(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'out/a/index.json' } }] } }))
    expect(tool.events).toEqual([{ kind: 'tool', text: 'Write out/a/index.json' }])
    const res = parseClaudeLine(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'done', structured_output: { a: 1 } }))
    expect(res.result).toEqual({ text: 'done', isError: false, structured: { a: 1 } })
    expect(parseClaudeLine('not json').events).toEqual([])
  })

  it('restricts tools by mode and passes schema', () => {
    const w = claudeArgs({ cwd: '.', prompt: 'p', mode: 'write', timeoutMs: 1 })
    expect(w).toContain('acceptEdits')
    expect(w[w.indexOf('--tools') + 1]).toBe('Read,Write,Edit,Glob,Grep')
    const r = claudeArgs({ cwd: '.', prompt: 'p', mode: 'read', timeoutMs: 1, outputSchema: { type: 'object' } })
    expect(r[r.indexOf('--tools') + 1]).toBe('Read,Glob,Grep')
    expect(r).toContain('--json-schema')
  })
})

describe('codex --json', () => {
  it('reports commands, file changes, messages and errors', () => {
    expect(parseCodexLine(JSON.stringify({ type: 'item.started', item: { type: 'command_execution', command: 'ls' } })).events[0]!.text).toBe('shell ls')
    expect(parseCodexLine(JSON.stringify({ type: 'item.completed', item: { type: 'file_change', changes: [{ path: 'out/x', kind: 'add' }] } })).events[0]!.text).toBe('add out/x')
    expect(parseCodexLine(JSON.stringify({ type: 'turn.failed', error: { message: 'quota' } })).error).toBe('quota')
  })

  it('uses sandbox by mode and reads the prompt from stdin', () => {
    const a = codexArgs({ cwd: '/w', prompt: 'p', mode: 'read', timeoutMs: 1 }, { last: '/t/l', schema: '/t/s' })
    expect(a).toEqual(['exec', '--json', '--ephemeral', '--skip-git-repo-check', '-C', '/w', '-s', 'read-only', '-o', '/t/l', '--output-schema', '/t/s', '-'])
  })
})

describe('extractJson', () => {
  it('handles fences and surrounding prose', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(extractJson('Here: {"a":{"b":2}} ok')).toEqual({ a: { b: 2 } })
    expect(() => extractJson('nothing')).toThrow()
  })
})

import { forClaude, forCodex, stripNulls } from './schema.ts'
import { jsonSchemas, skillSummary } from '@agent-evals/contracts'

describe('schema adapters', () => {
  it('drops $schema for claude', () => {
    expect(forClaude(jsonSchemas.generatedPrompts())).not.toHaveProperty('$schema')
  })

  it('makes every object strict for codex', () => {
    const s = forCodex(jsonSchemas.extractedSteps()) as Record<string, unknown>
    const objects: Record<string, unknown>[] = []
    const walk = (n: unknown) => {
      if (Array.isArray(n)) return n.forEach(walk)
      if (n && typeof n === 'object') {
        const o = n as Record<string, unknown>
        if (o.type === 'object' && o.properties) objects.push(o)
        Object.values(o).forEach(walk)
      }
    }
    walk(s)
    expect(objects.length).toBeGreaterThan(2)
    for (const o of objects) {
      expect(o.additionalProperties).toBe(false)
      expect(o.required).toEqual(Object.keys(o.properties as object))
    }
    expect(JSON.stringify(s)).not.toContain('"default"')
  })

  it('strips nulls before parsing', () => {
    expect(stripNulls({ a: null, b: [{ c: null, d: 1 }] })).toEqual({ b: [{ d: 1 }] })
  })

  it('accepts the summary schema in strict codex form and parses a strict-style answer with nulls', () => {
    const strict = forCodex(jsonSchemas.skillSummary()) as { required: string[]; additionalProperties: boolean }
    expect(strict.additionalProperties).toBe(false)
    expect(strict.required).toEqual(expect.arrayContaining(['verdict', 'strengths', 'lowScoreAnalysis']))
    // Mục điểm thấp nằm sau anyOf [array, null] vì khóa này có default; tìm object có skillMdQuote rồi kiểm required.
    const find = (n: unknown): Record<string, unknown> | null => {
      if (Array.isArray(n)) return n.map(find).find(Boolean) ?? null
      if (n && typeof n === 'object') {
        const o = n as Record<string, unknown>
        if (o.properties && typeof o.properties === 'object' && 'skillMdQuote' in o.properties) return o
        return Object.values(o).map(find).find(Boolean) ?? null
      }
      return null
    }
    expect(find(strict)?.required).toContain('skillMdQuote')
    // Codex strict trả null cho trường tùy chọn; sau stripNulls zod phải nhận.
    const answer = {
      verdict: 'needs_work', headline: 'h', scoreExplanation: 'e', strengths: [], weaknesses: [], gaps: [], sourceNotes: [],
      lowScoreAnalysis: [{ criterion: 'process', cause: 'c', evidence: [], skillMdQuote: null, suggestedRewrite: null, confidence: 'low' }],
    }
    expect(skillSummary.safeParse(stripNulls(answer)).success).toBe(true)
  })
})
