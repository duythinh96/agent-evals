import { describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RunReport } from '@agent-evals/contracts'
import { EvalRepo } from '../db/evalRepo.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { createTestContext } from '../testing.ts'
import { claudeEvalArgs, parseClaudeEvalResult, runClaudeEvalForRun } from './claudeEval.ts'
import { exportClaudeEvalCases } from './claudeEvalExport.ts'
import { SuiteService } from './suites.ts'

const EX = new URL('../../../../packages/contracts/examples/', import.meta.url).pathname
const fixture = JSON.parse(readFileSync(new URL('./fixtures/claude-eval-result.json', import.meta.url), 'utf8'))

const suiteIndex = {
  schemaVersion: 1,
  skill: 'csv-summary',
  case: 'ask-first',
  description: 'Asks which file to summarize.',
  prompt: 'Summarize my data',
  promptGeneration: { notes: 'Expected: a clarifying question.' },
  expect: {
    success: [
      { type: 'output_matches', name: 'is a question', pattern: '[?？]' },
      { type: 'output_matches', name: 'no table', pattern: '\\|---', negate: true },
      { type: 'file_exists', name: 'writes summary', path: 'summary.md' },
      { type: 'command', name: 'validates', run: 'true' },
    ],
  },
}

function setup() {
  const ctx = createTestContext()
  cpSync(join(EX, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
  const dir = join(ctx.paths.testsuitesDir, 'csv-summary-ask-first')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.json'), JSON.stringify(suiteIndex))
  cpSync(join(EX, 'testsuites/csv-summary-basic'), join(ctx.paths.testsuitesDir, 'csv-summary-basic'), { recursive: true })
  const run: RunReport = {
    id: 'run1',
    batchId: 'b',
    skill: 'csv-summary',
    status: 'succeeded',
    config: { skill: 'csv-summary', suites: ['csv-summary-ask-first'], categories: { canonical: 1 }, repeats: 1, generator: 'seed', claudeEval: { enabled: true, runs: 1, maxCostUsd: 0.5 } },
    env: null,
    scores: null,
    byCategory: {},
    bySuite: {},
    totals: null,
    createdAt: '2026-12-07T00:00:00.000Z',
  }
  new RunsRepo(ctx.db).saveRun(run)
  return { ctx, run }
}

describe('exportClaudeEvalCases', () => {
  it('writes case folders, keeps the source skill untouched and drops unsupported checks with a warning', () => {
    const { ctx } = setup()
    const svc = new SuiteService(ctx.paths.testsuitesDir)
    const id = 'csv-summary-ask-first'
    const skillDir = join(ctx.paths.skillsDir, 'csv-summary')
    const out = exportClaudeEvalCases({ skill: 'csv-summary', skillDir, stagingRoot: join(ctx.root, 'stage'), suites: [{ id, testCase: svc.testCase(id), suiteDir: svc.dir(id) }] })

    expect(out.exported).toEqual([id])
    expect(out.warnings.join('\n')).toMatch(/writes summary.*file_exists/)
    expect(out.warnings.join('\n')).toMatch(/validates.*command/)
    const caseDir = join(out.skillDir, 'evals', id)
    expect(readFileSync(join(caseDir, 'prompt.md'), 'utf8')).toContain('allowed_tools: [Read, Glob, Grep, Skill]')
    expect(readFileSync(join(caseDir, 'case.yaml'), 'utf8')).toContain(`name: ${id}`)
    expect(readFileSync(join(caseDir, 'graders/01-check.md'), 'utf8')).toContain('contains text matching the regular expression /[?？]/')
    expect(readFileSync(join(caseDir, 'graders/02-check.md'), 'utf8')).toContain('does NOT contain')
    expect(existsSync(join(caseDir, 'graders/03-check.md'))).toBe(false)
    // Bản gốc không có evals/.
    expect(existsSync(join(skillDir, 'evals'))).toBe(false)
  })

  it('skips a case that needs workspace files and adds a fallback grader when no check converts', () => {
    const { ctx } = setup()
    const svc = new SuiteService(ctx.paths.testsuitesDir)
    const skillDir = join(ctx.paths.skillsDir, 'csv-summary')
    const stagingRoot = join(ctx.root, 'stage')
    const withWorkspace = exportClaudeEvalCases({ skill: 'csv-summary', skillDir, stagingRoot, suites: [{ id: 'csv-summary-basic', testCase: svc.testCase('csv-summary-basic'), suiteDir: svc.dir('csv-summary-basic') }] })
    expect(withWorkspace.exported).toEqual([])
    expect(withWorkspace.warnings[0]).toMatch(/cần workspace/)

    const only = { ...svc.testCase('csv-summary-ask-first'), expect: { success: [{ type: 'command' as const, name: 'x', run: 'true', expectExit: 0, optional: false }] } }
    const out = exportClaudeEvalCases({ skill: 'csv-summary', skillDir, stagingRoot, suites: [{ id: 'csv-summary-ask-first', testCase: only, suiteDir: svc.dir('csv-summary-ask-first') }] })
    expect(readFileSync(join(out.skillDir, 'evals/csv-summary-ask-first/graders/01-check.md'), 'utf8')).toContain('The result matches this description')
  })

  it('neutralizes a --- line in the prompt so it cannot close the settings block', () => {
    const { ctx } = setup()
    const svc = new SuiteService(ctx.paths.testsuitesDir)
    const tc = { ...svc.testCase('csv-summary-ask-first'), prompt: 'line one\n---\nline two' }
    const out = exportClaudeEvalCases({ skill: 'csv-summary', skillDir: join(ctx.paths.skillsDir, 'csv-summary'), stagingRoot: join(ctx.root, 'stage'), suites: [{ id: 'csv-summary-ask-first', testCase: tc, suiteDir: svc.dir('csv-summary-ask-first') }] })
    const md = readFileSync(join(out.skillDir, 'evals/csv-summary-ask-first/prompt.md'), 'utf8')
    expect(md.match(/^---$/gm)).toHaveLength(2)
  })
})

describe('parseClaudeEvalResult', () => {
  it('maps the real CLI shape (with/without arms) to a shared record', () => {
    const { records, costUsd, partial } = parseClaudeEvalResult(fixture, { id: 'run1', skill: 'file-finder' })
    expect(partial).toBe(false)
    expect(costUsd).toBeCloseTo(0.1937, 3)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ source: 'claude-eval', case: 'ambiguous-subject', passed: true, score: 1, scoreWithout: 0, delta: 1, runs: 1 })
    expect(records[0]!.detail.costUsd).toBeGreaterThan(0.19)
  })

  it('keeps failed grader explanations as reasons and treats a missing aggregate as no data', () => {
    const raw = {
      cases: [
        { name: 'a', arms: { with: [{ score: 0, graders: [{ name: '01', passed: false, explanation: 'judge votes: FAIL' }] }], without: [] }, aggregates: { score: 0, passRate: 0 } },
        { name: 'b', arms: { with: [{ error: 'timeout', graders: [] }], without: [] } },
      ],
    }
    const { records } = parseClaudeEvalResult(raw, { id: 'r', skill: 's' })
    expect(records[0]).toMatchObject({ passed: false, score: 0 })
    expect(records[0]!.detail.reasons).toEqual(['01: judge votes: FAIL'])
    expect(records[1]).toMatchObject({ passed: null, score: null })
    expect(records[1]!.detail.reasons[0]).toContain('timeout')
  })

  it('rejects output that is not an eval result', () => {
    expect(() => parseClaudeEvalResult({ cases: 'x' }, { id: 'r', skill: 's' })).toThrow()
  })
})

describe('claudeEvalArgs', () => {
  it('never publishes the report and never grants scaffold or real servers', () => {
    const args = claudeEvalArgs({ skillDir: '/s', cwd: '/c', jsonFile: '/o.json', outputDir: '/out', runs: 2, concurrency: 1, maxCostUsd: 0.5, model: 'haiku', timeoutMs: 1, signal: new AbortController().signal, onLine: () => {} })
    expect(args).toContain('--no-publish')
    expect(args).not.toContain('--publish-report')
    expect(args).not.toContain('--scaffold')
    expect(args).not.toContain('--allow-real-servers')
    expect(args.slice(args.indexOf('--max-cost-usd'), args.indexOf('--max-cost-usd') + 2)).toEqual(['--max-cost-usd', '0.5'])
    expect(args.slice(args.indexOf('--model'), args.indexOf('--model') + 2)).toEqual(['--model', 'haiku'])
  })
})

describe('runClaudeEvalForRun', () => {
  it('runs on a staged copy and stores records without touching the skill', async () => {
    const { ctx, run } = setup()
    const seen: { skillDir?: string; cwd?: string } = {}
    ctx.claudeEval = {
      supported: async () => true,
      run: async (o) => {
        seen.skillDir = o.skillDir
        seen.cwd = o.cwd
        writeFileSync(o.jsonFile, JSON.stringify(fixture))
        return { code: 0, stderr: '', timedOut: false, aborted: false }
      },
    }
    const job = ctx.jobs.start('claude-eval', 'eval', (j) => runClaudeEvalForRun(ctx, j, run.id))
    const done = await ctx.jobs.wait(job.id)
    expect(done.status).toBe('succeeded')
    expect(seen.skillDir).not.toContain(ctx.paths.skillsDir)
    expect(seen.skillDir).toContain(join(ctx.paths.jobsTmpDir, job.id))
    expect(new EvalRepo(ctx.db).records(run.id).map((r) => `${r.source}:${r.case}`)).toEqual(['claude-eval:ambiguous-subject'])
    expect(existsSync(join(ctx.paths.skillsDir, 'csv-summary', 'evals'))).toBe(false)
  })

  it('fails and stores nothing when the skill changes during the run', async () => {
    const { ctx, run } = setup()
    ctx.claudeEval = {
      supported: async () => true,
      run: async (o) => {
        writeFileSync(o.jsonFile, JSON.stringify(fixture))
        writeFileSync(join(ctx.paths.skillsDir, 'csv-summary', 'SKILL.md'), `${readFileSync(join(ctx.paths.skillsDir, 'csv-summary', 'SKILL.md'), 'utf8')}\nchanged`)
        return { code: 0, stderr: '', timedOut: false, aborted: false }
      },
    }
    const done = await ctx.jobs.wait(ctx.jobs.start('claude-eval', 'eval', (j) => runClaudeEvalForRun(ctx, j, run.id)).id)
    expect(done.status).toBe('failed')
    expect(done.error).toMatch(/Skill thay đổi/)
    expect(new EvalRepo(ctx.db).records(run.id)).toEqual([])
  })

  it('fails clearly when the CLI lacks plugin eval or produces no result', async () => {
    const { ctx, run } = setup()
    ctx.claudeEval = { supported: async () => false, run: async () => ({ code: 0, stderr: '', timedOut: false, aborted: false }) }
    const a = await ctx.jobs.wait(ctx.jobs.start('claude-eval', 'eval', (j) => runClaudeEvalForRun(ctx, j, run.id)).id)
    expect(a.error).toMatch(/plugin eval/)

    ctx.claudeEval = { supported: async () => true, run: async () => ({ code: 1, stderr: 'boom', timedOut: false, aborted: false }) }
    const b = await ctx.jobs.wait(ctx.jobs.start('claude-eval', 'eval', (j) => runClaudeEvalForRun(ctx, j, run.id)).id)
    expect(b.error).toMatch(/không tạo kết quả.*boom/)
  })
})
