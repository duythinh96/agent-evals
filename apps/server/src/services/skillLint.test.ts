import { describe, expect, it } from 'vitest'
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../app.ts'
import { createTestContext } from '../testing.ts'
import { lintCliPath, lintSkill, parseLint } from './skillLint.ts'

const EXAMPLE = new URL('../../../../packages/contracts/examples/skills/csv-summary', import.meta.url).pathname

function brokenSkill(): string {
  const dir = mkdtempSync(join(tmpdir(), 'lint-'))
  const skill = join(dir, 'broken-skill')
  mkdirSync(skill)
  writeFileSync(
    join(skill, 'SKILL.md'),
    '---\nname: broken-skill\ndescription: Does something with files.\n---\n\n# Steps\n\nSee [the guide](references/missing.md) first.\n',
  )
  return skill
}

describe('skill lint (agent-skill-evals check)', () => {
  it('finds the CLI shipped with the package', () => {
    expect(lintCliPath()).toMatch(/agent-skill-evals[\\/]dist[\\/]cli[\\/]init\.mjs$/)
  })

  it('lints the sample skill: no errors, only skill.* findings (no Test Pack noise)', async () => {
    const result = await lintSkill(EXAMPLE)
    expect(result.ok).toBe(true)
    expect(result.errors).toBe(0)
    expect(result.items.every((i) => i.id.startsWith('skill.'))).toBe(true)
    expect(result.items.some((i) => i.id === 'skill.routing.boundary' && i.severity === 'warning' && i.fix)).toBe(true)
  })

  it('reports a missing referenced file as an error with a relative path', async () => {
    const result = await lintSkill(brokenSkill())
    expect(result.ok).toBe(false)
    expect(result.errors).toBeGreaterThan(0)
    expect(result.items).toContainEqual(expect.objectContaining({ severity: 'error', id: 'skill.reference.missing', message: expect.stringContaining('missing.md') }))
    expect(result.items.every((i) => !i.file || !i.file.startsWith('/'))).toBe(true)
  })

  it('parses JSON output and drops Test Pack diagnostics', () => {
    const json = JSON.stringify({
      diagnostics: [
        { level: 'error', code: 'test_pack.read', message: 'ENOENT' },
        { level: 'warning', code: 'budget.missing', message: 'no budget' },
        { level: 'warning', code: 'skill.size', message: 'long', path: '/s/SKILL.md', suggestion: 'split' },
      ],
    })
    expect(parseLint(json, '/s')).toEqual({ ok: true, errors: 0, warnings: 1, items: [{ severity: 'warning', id: 'skill.size', message: 'long', fix: 'split', file: 'SKILL.md' }] })
    expect(() => parseLint('not json', '/s')).toThrow()
  })

  it('serves /api/skills/:name/lint via GET and POST, 404 for an unknown skill', async () => {
    const ctx = createTestContext()
    const app = createApp(ctx)
    cpSync(EXAMPLE, join(ctx.paths.skillsDir, 'csv-summary'), { recursive: true })
    const get = await app.request('/api/skills/csv-summary/lint')
    expect(get.status).toBe(200)
    expect(await get.json()).toMatchObject({ ok: true, errors: 0 })
    expect((await app.request('/api/skills/csv-summary/lint', { method: 'POST' })).status).toBe(200)
    expect((await app.request('/api/skills/nope/lint')).status).toBe(404)
  })
})
