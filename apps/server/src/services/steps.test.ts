import { describe, expect, it } from 'vitest'
import { cpSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from '../app.ts'
import { createTestContext, fakeAgent } from '../testing.ts'
import { mapStep, numberedItems, parseSteps } from './stepsParser.ts'
import { ensureSteps } from './steps.ts'

const EXAMPLES = new URL('../../../../packages/contracts/examples/', import.meta.url).pathname
const example = readFileSync(join(EXAMPLES, 'skills/csv-summary/SKILL.md'), 'utf8')

describe('stepsParser', () => {
  it('maps the example skill to bash → bash → write in strict order', () => {
    const s = parseSteps(example)!
    expect(s.order).toBe('strict')
    expect(s.steps.map((x) => x.match)).toEqual([
      { tool: 'bash', argMatches: 'validate\\.sh' },
      { tool: 'bash', argMatches: 'summarize\\.mjs' },
      { tool: 'write|edit', argMatches: 'summary\\.md' },
    ])
  })

  it('prefers the list under a Steps heading and ignores code fences', () => {
    const md = '# Intro\n1. a `x.md`\n2. b\n\n```\n1. not a step\n```\n## Workflow\n1. Read `references/guide.md`\n2. Run `sh scripts/do.sh`\n'
    expect(numberedItems(md)).toEqual(['Read `references/guide.md`', 'Run `sh scripts/do.sh`'])
    expect(parseSteps(md)!.steps[0]!.match).toEqual({ tool: 'read', argMatches: 'guide\\.md' })
  })

  it('returns null for prose-only skills or unmappable steps', () => {
    expect(parseSteps('---\nname: x\ndescription: y\n---\nJust be helpful.')).toBeNull()
    expect(parseSteps('1. Think carefully about the problem\n2. Run `sh scripts/a.sh`')).toBeNull()
    expect(mapStep('Reply to the user with the result', 0)).toBe('skip')
  })

  it('detects "any order" as partial', () => {
    expect(parseSteps('Do these in any order:\n1. Run `sh scripts/a.sh`\n2. Run `sh scripts/b.sh`')!.order).toBe('partial')
  })
})

describe('steps service', () => {
  function setup(skillMd: string, agentResult?: object) {
    const ctx = createTestContext({ agents: { codex: fakeAgent('codex', () => ({ finalText: JSON.stringify(agentResult ?? {}) })) } })
    const dir = join(ctx.paths.skillsDir, 'demo')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'SKILL.md'), skillMd)
    return { ctx, dir }
  }

  it('caches parsed steps per skill hash', async () => {
    const { ctx, dir } = setup(example)
    const a = await ensureSteps(ctx.db, 'demo', dir)
    expect(a!.source).toBe('parsed')
    writeFileSync(join(dir, 'SKILL.md'), `${example}\n`)
    const b = await ensureSteps(ctx.db, 'demo', dir)
    expect(b!.skillHash).not.toBe(a!.skillHash)
  })

  it('falls back to the agent CLI and validates its JSON', async () => {
    const steps = { order: 'strict', forbidden: [], steps: [{ id: 'run', match: { tool: 'bash', argMatches: 'go\\.sh' } }] }
    const { ctx, dir } = setup('---\nname: demo\ndescription: d\n---\nUse go.sh when asked.', steps)
    expect(await ensureSteps(ctx.db, 'demo', dir)).toBeNull()
    const s = await ensureSteps(ctx.db, 'demo', dir, { agents: ctx.agents, cli: 'codex' })
    expect(s).toMatchObject({ source: 'codex', steps: [{ id: 'run' }] })
  })

  it('exposes steps over HTTP, saves manual edits and runs the parser job', async () => {
    const ctx = createTestContext()
    cpSync(join(EXAMPLES, 'skills/csv-summary'), join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
    const app = createApp(ctx)
    expect((await (await app.request('/api/skills/csv-summary/steps')).json()).steps).toBeNull()
    const job = await (await app.request('/api/skills/csv-summary/steps/extract', { method: 'POST', body: JSON.stringify({ cli: 'parser' }) })).json()
    expect((await ctx.jobs.wait(job.id)).status).toBe('succeeded')
    expect((await (await app.request('/api/skills/csv-summary/steps')).json()).steps.source).toBe('parsed')
    const bad = await app.request('/api/skills/csv-summary/steps', { method: 'PUT', body: JSON.stringify({ steps: [{ id: 'x', match: { tool: 'bash', argMatches: '(' } }] }) })
    expect(bad.status).toBe(400)
    const ok = await app.request('/api/skills/csv-summary/steps', { method: 'PUT', body: JSON.stringify({ steps: [{ id: 'x', match: { tool: 'bash' } }] }) })
    expect((await ok.json()).source).toBe('manual')
  })
})

import { normalizeRegexes } from './steps.ts'
describe('normalizeRegexes', () => {
  it('collapses double-escaped backslashes', () => {
    const r = normalizeRegexes({ steps: [{ id: 'a', match: { tool: 'bash', argMatches: 'validate\\\\\\.sh' } }], forbidden: [] }) as { steps: { match: { argMatches: string } }[] }
    expect(r.steps[0]!.match.argMatches).toBe('validate\\.sh')
    expect(new RegExp(r.steps[0]!.match.argMatches).test('{"command":"sh validate.sh"}')).toBe(true)
  })
})

it('extracts Step N headings with commands in fenced code blocks', () => {
  const markdown = [
    '## Step 1',
    'Run the validation command.',
    '```sh',
    'sh scripts/validate.sh',
    '```',
    '## Step 2',
    'Run the summary command.',
    '```sh',
    'node scripts/summarize.mjs',
    '```',
  ].join('\n')
  expect(parseSteps(markdown)?.steps.map((step) => step.match)).toEqual([
    { tool: 'bash', argMatches: 'validate\\.sh' },
    { tool: 'bash', argMatches: 'summarize\\.mjs' },
  ])
})
