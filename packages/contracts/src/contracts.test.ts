import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  CATEGORY_INFO,
  PROMPT_CATEGORIES,
  WEIGHTS,
  gradeFor,
  jsonSchemas,
  promptSet,
  claudeEvalConfig,
  evalRecord,
  runConfig,
  runnerConfig,
  skillSummary,
  validateTestCase,
} from './index.ts'

const example = JSON.parse(readFileSync(new URL('../examples/testsuites/csv-summary-basic/index.json', import.meta.url), 'utf8'))

describe('testCase', () => {
  it('accepts the example and fills defaults', () => {
    const r = validateTestCase(example, 'csv-summary-basic')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.limits.timeoutSec).toBe(300)
      expect(r.value.expect.success[1]).toMatchObject({ type: 'command', expectExit: 0 })
    }
  })

  it('rejects an empty prompt', () => {
    const r = validateTestCase({ ...example, prompt: '' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join()).toMatch(/prompt/)
  })

  it('accepts a hand-written suite with only the documented required fields', () => {
    const result = validateTestCase({
      schemaVersion: 1,
      skill: 'csv-summary',
      case: 'manual',
      prompt: 'Tóm tắt sales.csv',
    }, 'csv-summary-manual')

    expect(result).toMatchObject({
      ok: true,
      value: { workspace: 'workspace', expect: { success: [] }, limits: { timeoutSec: 600 } },
    })
  })

  it('reports the field when the prompt is omitted', () => {
    const result = validateTestCase({ schemaVersion: 1, skill: 'csv-summary', case: 'manual' })

    expect(result).toMatchObject({ ok: false, errors: [expect.stringMatching(/^prompt:/)] })
  })

  it('rejects non-kebab case names', () => {
    expect(validateTestCase({ ...example, case: 'Basic Case' }).ok).toBe(false)
  })

  it('rejects folder name not matching skill-case', () => {
    const r = validateTestCase(example, 'other-basic')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0]).toMatch(/csv-summary-basic/)
  })

  it('rejects invalid regex in checks', () => {
    const bad = { ...example, expect: { success: [{ type: 'output_matches', pattern: '([' }] } }
    expect(validateTestCase(bad).ok).toBe(false)
  })
})

describe('prompt categories', () => {
  it('has metadata for every category', () => {
    for (const c of PROMPT_CATEGORIES) expect(CATEGORY_INFO[c].guide.length).toBeGreaterThan(10)
    expect(CATEGORY_INFO.irrelevant.expectTrigger).toBe('must_not')
  })

  it.each(['noisy', 'edge_input', 'conflict'] as const)('counts %s towards success when trigger is required', (category) => {
    expect(CATEGORY_INFO[category].expectTrigger).toBe('must')
    expect(CATEGORY_INFO[category].countsFor).toContain('success')
  })

  it('rejects workspace override escaping the workspace', () => {
    const r = promptSet.safeParse({
      suite: 's',
      generator: 'claude',
      prompts: [{ id: 'p1', category: 'edge_input', text: 'x', expectTrigger: 'must', workspaceOverride: [{ path: '../x', content: '' }] }],
    })
    expect(r.success).toBe(false)
  })
})

describe('scoring constants', () => {
  it('weights sum to 100', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100)
  })

  it('grades on rounded score', () => {
    expect(gradeFor(89.96)).toBe('A')
    expect(gradeFor(89.94)).toBe('B')
    expect(gradeFor(59.94)).toBe('F')
    expect(gradeFor(60)).toBe('D')
  })
})

describe('json schemas', () => {
  it('exports a JSON schema for the stored prompt set', () => {
    expect(jsonSchemas).toHaveProperty('promptSet', expect.any(Function))
  })

  it('exports JSON schema for agent CLIs', () => {
    const s = jsonSchemas.testCase() as { required?: string[] }
    expect(s.required).toContain('prompt')
    expect(jsonSchemas.generatedPrompts()).toHaveProperty('properties.prompts')
    expect(jsonSchemas.extractedSteps()).toHaveProperty('properties.steps')
  })
})

describe('runnerConfig', () => {
  it('rejects shell metacharacters in apt package names', () => {
    const base = {
      piVersion: '1.6.1', baseImage: 'node:24-bookworm-slim', aptPackages: ['git; rm -rf /'], installCommands: [], piArgs: [],
      concurrency: 2, timeoutSec: 600, defaultBudget: {}, retention: { tmpDays: 7, jobDays: 3, containerMaxAgeMin: 120 },
    }
    expect(runnerConfig.safeParse(base).success).toBe(false)
    expect(runnerConfig.safeParse({ ...base, aptPackages: ['git', 'ripgrep'] }).success).toBe(true)
  })
})

describe('skillSummary', () => {
  const minimal = { verdict: 'good', headline: 'Ổn', scoreExplanation: 'Điểm cao vì trigger tốt' }

  it('fills list defaults and accepts a full low-score item', () => {
    const r = skillSummary.parse({
      ...minimal,
      lowScoreAnalysis: [{ criterion: 'process', cause: 'Thiếu bước validate', skillMdQuote: 'Run validate.sh', confidence: 'medium' }],
    })
    expect(r.strengths).toEqual([])
    expect(r.lowScoreAnalysis[0]?.evidence).toEqual([])
  })

  it('rejects an unknown verdict and an empty headline', () => {
    expect(skillSummary.safeParse({ ...minimal, verdict: 'great' }).success).toBe(false)
    expect(skillSummary.safeParse({ ...minimal, headline: '' }).success).toBe(false)
  })

  it('exports a JSON Schema agents can follow', () => {
    const schema = jsonSchemas.skillSummary() as { properties: Record<string, unknown>; required: string[] }
    expect(Object.keys(schema.properties)).toContain('lowScoreAnalysis')
    expect(schema.required).toEqual(expect.arrayContaining(['verdict', 'headline', 'scoreExplanation']))
  })
})

describe('evalRecord and claudeEvalConfig', () => {
  it('defaults Claude eval to disabled with a cost ceiling', () => {
    expect(claudeEvalConfig.parse({})).toMatchObject({ enabled: false, runs: 1, maxCostUsd: 1 })
  })

  it('rejects scores outside 0..1', () => {
    const base = { runId: 'r', skill: 's', source: 'pi', case: 'c', passed: true, runs: 1, detail: {}, createdAt: 'now' }
    expect(evalRecord.safeParse({ ...base, score: 1.2 }).success).toBe(false)
    const ok = evalRecord.parse({ ...base, score: 0.5 })
    expect(ok.scoreWithout).toBeNull()
    expect(ok.detail.reasons).toEqual([])
  })

  it('keeps run config backwards compatible', () => {
    const r = runConfig.parse({ skill: 's', suites: ['s-a'], categories: {}, generator: 'seed' })
    expect(r.claudeEval).toBeUndefined()
    expect(r.summaryCli).toBeUndefined()
  })
})
