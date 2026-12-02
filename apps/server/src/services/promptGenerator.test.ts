import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { testCase } from '@agent-evals/contracts'
import { fakeAgent } from '../testing.ts'
import { effectiveCounts, generatePromptSet, rejectReason } from './promptGenerator.ts'

const EX = new URL('../../../../packages/contracts/examples/', import.meta.url).pathname
const tc = testCase.parse(JSON.parse(readFileSync(join(EX, 'testsuites/csv-summary-basic/index.json'), 'utf8')))
const base = { skill: 'csv-summary', skillDir: join(EX, 'skills/csv-summary'), suite: 'csv-summary-basic', suiteDir: join(EX, 'testsuites/csv-summary-basic'), testCase: tc }

describe('prompt generator', () => {
  it('filters counts by allowedCategories', () => {
    const t = { ...tc, promptGeneration: { allowedCategories: ['canonical' as const] } }
    expect(effectiveCounts(t, { canonical: 2, irrelevant: 1, vague: 0 })).toEqual({ canonical: 2 })
  })

  it('rejects skill names in paraphrases', () => {
    expect(rejectReason('csv-summary', 'paraphrase', 'Use csv summary please')).toMatch(/tên skill/)
    expect(rejectReason('csv-summary', 'canonical', 'Summarize it')).toBeNull()
  })

  it('seed mode uses the seed prompt without calling an agent', async () => {
    const s = await generatePromptSet({ ...base, counts: { canonical: 3, explicit: 1, irrelevant: 2 }, generator: 'seed', workDir: mkdtempSync(join(tmpdir(), 'pg-')) })
    expect(s.prompts.map((p) => [p.id, p.expectTrigger])).toEqual([['canonical-1', 'must'], ['explicit-1', 'n/a']])
    expect(s.prompts[1]!.text.startsWith('/skill:csv-summary ')).toBe(true)
    expect(s.warnings[0]).toMatch(/irrelevant/)
  })

  it('validates agent output, retries for missing prompts and assigns expectations', async () => {
    let call = 0
    const agent = fakeAgent('claude', (o) => {
      call++
      if (call === 1) {
        expect(o.prompt).toContain('irrelevant × 1')
        return {
          structured: {
            prompts: [
              { category: 'paraphrase', text: 'Give me an overview of sales.csv in summary.md' },
              { category: 'paraphrase', text: 'run csv-summary on it' },
              { category: 'explicit', text: 'summarize sales.csv' },
              { category: 'edge_input', text: 'Summarize sales.csv', workspaceOverride: [{ path: 'sales.csv', content: '' }] },
            ],
          },
        }
      }
      expect(o.prompt).toContain('Already have these')
      return { finalText: '```json\n{"prompts":[{"category":"irrelevant","text":"Write a haiku about rain"}]}\n```' }
    })
    const s = await generatePromptSet({ ...base, counts: { paraphrase: 1, explicit: 1, edge_input: 1, irrelevant: 1 }, generator: 'claude', agents: { claude: agent, codex: agent }, workDir: mkdtempSync(join(tmpdir(), 'pg-')) })
    expect(s.prompts.map((p) => `${p.id}:${p.expectTrigger}`)).toEqual(['paraphrase-1:must', 'explicit-1:n/a', 'edge_input-1:must', 'irrelevant-1:must_not'])
    expect(s.prompts[1]!.text).toBe('/skill:csv-summary summarize sales.csv')
    expect(s.prompts[2]!.workspaceOverride).toEqual([{ path: 'sales.csv', content: '' }])
    expect(call).toBe(2)
  })

  it('fails when the agent errors', async () => {
    const agent = fakeAgent('codex', () => ({ ok: false, error: 'quota' }))
    await expect(generatePromptSet({ ...base, counts: { canonical: 1 }, generator: 'codex', agents: { claude: agent, codex: agent }, workDir: mkdtempSync(join(tmpdir(), 'pg-')) })).rejects.toThrow('quota')
  })
})

describe('prompt generator edge cases', () => {
  it('requires the exact skill identifier in explicit prompts', async () => {
    const agent = fakeAgent('claude', () => ({
      structured: { prompts: [{ category: 'explicit', text: '/skill:csv-summary-other Summarize sales.csv' }] },
    }))
    const result = await generatePromptSet({
      ...base,
      counts: { explicit: 1 },
      generator: 'claude',
      agents: { claude: agent, codex: agent },
      workDir: tmpdir(),
    })
    expect(result.prompts[0]?.text).toMatch(/^\/skill:csv-summary\s/)
  })

  it('keeps valid prompts and warns when the retry fails', async () => {
    let calls = 0
    const agent = fakeAgent('claude', () => {
      calls++
      if (calls === 2) return { ok: false, error: 'quota' }
      return { structured: { prompts: [{ category: 'canonical', text: 'Summarize sales.csv' }] } }
    })
    const result = await generatePromptSet({
      ...base,
      counts: { canonical: 2 },
      generator: 'claude',
      agents: { claude: agent, codex: agent },
      workDir: tmpdir(),
    })
    expect(calls).toBe(2)
    expect(result.prompts).toHaveLength(1)
    expect(result.warnings.join(' ')).toMatch(/Thiếu 1 prompt loại canonical/)
  })
})

describe('generation guides', () => {
  const prompts = new URL('../prompts/', import.meta.url).pathname
  it('asks for prompts in the language of the seed prompt, not a fixed language', () => {
    const guide = readFileSync(join(prompts, 'prompt-guide.md'), 'utf8')
    expect(guide).toMatch(/same language as the seed prompt/)
    expect(guide).not.toMatch(/English or Vietnamese/)
  })

  it('lets cases that must not run the skill workflow declare an empty process', () => {
    const guide = readFileSync(join(prompts, 'suite-guide.md'), 'utf8')
    expect(guide).toMatch(/"process": \{ "steps": \[\] \}/)
  })

  it('accepts a case with an empty process override', () => {
    const parsed = testCase.parse({ ...tc, expect: { ...tc.expect, process: { steps: [] } } })
    expect(parsed.expect.process?.steps).toEqual([])
  })
})
