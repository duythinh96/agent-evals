import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { createApp } from '../app.ts'
import { createTestContext } from '../testing.ts'
import { parseFrontmatter } from '../services/frontmatter.ts'

const SKILL = '---\nname: csv-summary\ndescription: Summarize a CSV file into summary.md with row count and stats.\n---\n\n# Steps\n'

function form(files: Record<string, string>, root = 'csv-summary') {
  const fd = new FormData()
  const paths: string[] = []
  for (const [p, content] of Object.entries(files)) {
    fd.append('files', new File([content], p.split('/').pop()!))
    paths.push(`${root}/${p}`)
  }
  fd.append('paths', JSON.stringify(paths))
  return fd
}

describe('frontmatter', () => {
  it('parses scalars, quotes and folded blocks', () => {
    const r = parseFrontmatter('---\nname: x\ndescription: >\n  line one\n  line two\nflag: "true"\n---\nbody')
    expect(r).toEqual({ data: { name: 'x', description: 'line one line two', flag: 'true' }, body: 'body' })
    expect(parseFrontmatter('no fm')).toBeNull()
  })
})

describe('skill routes', () => {
  it('uploads a folder, strips the wrapper dir and lists it', async () => {
    const ctx = createTestContext()
    const app = createApp(ctx)
    const res = await app.request('/api/skills', { method: 'POST', body: form({ 'SKILL.md': SKILL, 'scripts/run.sh': 'echo hi' }) })
    expect(res.status).toBe(201)
    expect(await res.json()).toMatchObject({ name: 'csv-summary', files: 2, warnings: [] })
    expect(existsSync(join(ctx.paths.skillsDir, 'csv-summary', 'scripts', 'run.sh'))).toBe(true)
    const list = await (await app.request('/api/skills')).json()
    expect(list.map((s: { name: string }) => s.name)).toEqual(['csv-summary'])
    expect(list[0]).toMatchObject({ description: 'Summarize a CSV file into summary.md with row count and stats.' })
    const detail = await (await app.request('/api/skills/csv-summary')).json()
    expect(detail.fileList.map((f: { path: string }) => f.path)).toEqual(['SKILL.md', 'scripts/run.sh'])
    expect(await (await app.request('/api/skills/csv-summary/file?path=scripts/run.sh')).text()).toBe('echo hi')
  })

  it('accepts a zip and refuses duplicates unless overwrite', async () => {
    const ctx = createTestContext()
    const app = createApp(ctx)
    const zip = zipSync({ 'pkg/SKILL.md': strToU8(SKILL), 'pkg/__MACOSX/x': strToU8('junk') })
    const send = (q = '') => {
      const fd = new FormData()
      fd.append('zip', new File([zip], 'skill.zip'))
      return app.request(`/api/skills${q}`, { method: 'POST', body: fd })
    }
    expect((await send()).status).toBe(201)
    expect((await send()).status).toBe(409)
    expect((await send('?overwrite=1')).status).toBe(201)
    expect(readdirSync(ctx.paths.skillsDir)).toEqual(['csv-summary'])
  })

  it('rejects missing SKILL.md, bad names and path traversal', async () => {
    const app = createApp(createTestContext())
    const r1 = await app.request('/api/skills', { method: 'POST', body: form({ 'README.md': 'x' }) })
    expect(r1.status).toBe(400)
    expect((await r1.json()).error).toMatch(/SKILL\.md/)
    const r2 = await app.request('/api/skills', { method: 'POST', body: form({ 'SKILL.md': '---\nname: Bad Name\ndescription: x\n---\n' }) })
    expect((await r2.json()).error).toMatch(/name/)
    const zip = zipSync({ 'SKILL.md': strToU8(SKILL), '../evil.sh': strToU8('x') })
    const fd = new FormData()
    fd.append('zip', new File([zip], 's.zip'))
    const r3 = await app.request('/api/skills', { method: 'POST', body: fd })
    expect(r3.status).toBe(400)
    expect((await r3.json()).error).toMatch(/Đường dẫn không hợp lệ/)
  })

  it('rejects a zip without SKILL.md with a clear error', async () => {
    const app = createApp(createTestContext())
    const fd = new FormData()
    fd.append('zip', new File([zipSync({ 'README.md': strToU8('Example') })], 'skill.zip'))

    const res = await app.request('/api/skills', { method: 'POST', body: fd })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/Không thấy SKILL\.md/)
  })

  it('rejects a folder upload that declares two root manifests', async () => {
    const app = createApp(createTestContext())
    const fd = form({ 'SKILL.md': SKILL })
    fd.append('files', new File([SKILL], 'SKILL.md'))
    fd.set('paths', JSON.stringify(['csv-summary/SKILL.md', 'csv-summary/SKILL.md']))

    const res = await app.request('/api/skills', { method: 'POST', body: fd })
    expect(res.status).toBe(400)
    expect(await (await app.request('/api/skills')).json()).toEqual([])
  })

  it('warns when model invocation is disabled and deletes skills', async () => {
    const ctx = createTestContext()
    const app = createApp(ctx)
    const md = '---\nname: manual\ndescription: Only run when explicitly asked by the user to do the thing.\ndisable-model-invocation: true\n---\n'
    const res = await app.request('/api/skills', { method: 'POST', body: form({ 'SKILL.md': md }, 'manual') })
    expect((await res.json()).warnings[0]).toMatch(/disable-model-invocation/)
    expect((await app.request('/api/skills/manual', { method: 'DELETE' })).status).toBe(200)
    expect((await app.request('/api/skills/manual')).status).toBe(404)
  })
})
