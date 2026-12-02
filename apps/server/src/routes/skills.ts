import { Hono } from 'hono'
import { z } from 'zod'
import { agentCli } from '@agent-evals/contracts'
import type { AppContext } from '../context.ts'
import { HttpError, parseOr400 } from '../http.ts'
import { MAX_SKILL_BYTES, SkillService, hashDir, unzipSkill, type SkillFile } from '../services/skills.ts'
import { lintSkill } from '../services/skillLint.ts'
import { StepsStore, extractStepsWithAgent, parseSkillSteps, saveManualSteps } from '../services/steps.ts'

export function skillRoutes(ctx: AppContext): Hono {
  const r = new Hono()
  const skills = new SkillService(ctx.paths.skillsDir)
  const steps = new StepsStore(ctx.db)

  /** Sau khi upload: thử parser tất định (miễn phí). Trích bằng agent CLI chỉ khi người dùng bấm hoặc lúc chạy test. */
  const onInstalled = (name: string) => {
    const parsed = parseSkillSteps(name, skills.dir(name))
    if (parsed) steps.save(parsed)
  }

  r.get('/:name/steps', (c) => {
    const name = c.req.param('name')
    if (!skills.exists(name)) throw new HttpError(404, `Không có skill ${name}`)
    const hash = hashDir(skills.dir(name))
    return c.json({ hash, steps: steps.get(name, hash) })
  })
  r.put('/:name/steps', async (c) => {
    const name = c.req.param('name')
    if (!skills.exists(name)) throw new HttpError(404, `Không có skill ${name}`)
    return c.json(saveManualSteps(ctx.db, name, skills.dir(name), await c.req.json()))
  })
  r.post('/:name/steps/extract', async (c) => {
    const name = c.req.param('name')
    if (!skills.exists(name)) throw new HttpError(404, `Không có skill ${name}`)
    const body = parseOr400(z.object({ cli: agentCli.or(z.literal('parser')) }), await c.req.json())
    const job = ctx.jobs.start('steps-extract', `Trích bước process của ${name} (${body.cli})`, async (j) => {
      const dir = skills.dir(name)
      if (body.cli === 'parser') {
        const parsed = parseSkillSteps(name, dir)
        if (!parsed) throw new Error('Parser không tách được bước (cần danh sách đánh số ≥ 2 bước, mỗi bước có lệnh/tệp trong `code`). Thử Claude/Codex.')
        return steps.save(parsed)
      }
      return steps.save(
        await extractStepsWithAgent(ctx.agents, body.cli, name, dir, { signal: j.signal, onEvent: (e) => j.log(`[${e.kind}] ${e.text}`), rawLogFile: `${j.dir}/agent.jsonl` }),
      )
    })
    return c.json(job, 202)
  })

  /** Kiểm tra tĩnh chất lượng SKILL.md bằng agent-skill-evals (không gọi agent, không tốn token). */
  const lint = async (name: string) => {
    if (!skills.exists(name)) throw new HttpError(404, `Không có skill ${name}`)
    return lintSkill(skills.dir(name))
  }
  r.get('/:name/lint', async (c) => c.json(await lint(c.req.param('name'))))
  r.post('/:name/lint', async (c) => c.json(await lint(c.req.param('name'))))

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
    // Chặn theo Content-Length trước khi parse multipart (dư 1 MB cho phần biên/tên tệp).
    const declared = Number(c.req.header('content-length') ?? 0)
    if (declared > MAX_SKILL_BYTES + 1024 * 1024) throw new HttpError(413, 'Skill quá lớn (> 20 MB)')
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
    onInstalled(summary.name)
    return c.json(summary, 201)
  })

  return r
}
