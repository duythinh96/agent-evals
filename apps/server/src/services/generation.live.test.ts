import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { testCase } from '@agent-evals/contracts'
import { defaultAgents } from '../agents/index.ts'
import { generatePromptSet } from './promptGenerator.ts'
import { extractStepsWithAgent } from './steps.ts'

// Gọi Claude/Codex thật với skill mẫu csv-summary.
const EX = new URL('../../../../packages/contracts/examples/', import.meta.url).pathname
const tc = testCase.parse(JSON.parse(readFileSync(join(EX, 'testsuites/csv-summary-basic/index.json'), 'utf8')))

describe('generation (live)', () => {
  it('claude writes prompts for several categories', async () => {
    const s = await generatePromptSet({
      skill: 'csv-summary', skillDir: join(EX, 'skills/csv-summary'), suite: 'csv-summary-basic', suiteDir: join(EX, 'testsuites/csv-summary-basic'),
      testCase: tc, counts: { paraphrase: 2, noisy: 1, near_miss: 1, irrelevant: 1, edge_input: 1 }, generator: 'claude', agents: defaultAgents,
      workDir: mkdtempSync(join(tmpdir(), 'pg-live-')),
    })
    writeFileSync(join(tmpdir(), 'agent-evals-live-prompts.json'), JSON.stringify(s, null, 2))
    expect(s.prompts.length).toBeGreaterThanOrEqual(5)
    expect(new Set(s.prompts.map((p) => p.category)).size).toBeGreaterThanOrEqual(5)
  })

  it('codex extracts process steps from SKILL.md', async () => {
    const s = await extractStepsWithAgent(defaultAgents, 'codex', 'csv-summary', join(EX, 'skills/csv-summary'))
    writeFileSync(join(tmpdir(), 'agent-evals-live-steps.json'), JSON.stringify(s, null, 2))
    expect(s.steps.length).toBeGreaterThanOrEqual(2)
    expect(JSON.stringify(s.steps)).toMatch(/validate/)
  })
})
