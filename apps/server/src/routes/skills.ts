import { Hono } from 'hono'
import type { AppContext } from '../context.ts'
import { HttpError } from '../http.ts'
import { SkillService, unzipSkill, type SkillFile } from '../services/skills.ts'

export function skillRoutes(ctx: AppContext, hooks: { onInstalled?: (name: string) => void } = {}): Hono {
  const r = new Hono()
  const skills = new SkillService(ctx.paths.skillsDir)

  r.get('/', (c) => c.json(skills.list()))
  r.get('/:name', (c) => c.json(skills.detail(c.req.param('name'))))
  r.get('/:name/file', (c) => c.text(skills.readFile(c.req.param('name'), c.req.query('path') ?? '')))
  r.delete('/:name', (c) => {
    skills.remove(c.req.param('name'))
    return c.json({ ok: true })
  })

  /**
   * multipart/form-data: `zip` (một tệp .zip) hoặc `files` (nhiều tệp) kèm `paths` (JSON mảng đường dẫn tương đối,
   * cùng thứ tự với `files`, lấy từ webkitRelativePath). `?overwrite=1` để ghi đè skill trùng tên.
   */
  r.post('/', async (c) => {
    const body = await c.req.parseBody({ all: true })
    const overwrite = c.req.query('overwrite') === '1'
    let files: SkillFile[]
    const zip = body.zip
    if (zip instanceof File) {
      files = unzipSkill(new Uint8Array(await zip.arrayBuffer()))
    } else {
      const list = ([] as unknown[]).concat(body.files ?? []).filter((f): f is File => f instanceof File)
      if (list.length === 0) throw new HttpError(400, 'Chưa chọn tệp hoặc thư mục skill')
      let paths: string[] = list.map((f) => f.name)
      if (typeof body.paths === 'string') {
        try {
          const parsed = JSON.parse(body.paths) as unknown
          if (Array.isArray(parsed) && parsed.length === list.length) paths = parsed.map(String)
        } catch {
          throw new HttpError(400, 'paths phải là JSON mảng chuỗi')
        }
      }
      files = await Promise.all(list.map(async (f, i) => ({ path: paths[i]!, data: new Uint8Array(await f.arrayBuffer()) })))
    }
    const summary = skills.install(files, { overwrite })
    hooks.onInstalled?.(summary.name)
    return c.json(summary, 201)
  })

  return r
}
