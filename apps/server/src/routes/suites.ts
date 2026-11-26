import { Hono } from 'hono'
import { z } from 'zod'
import { agentCli } from '@agent-evals/contracts'
import type { AppContext } from '../context.ts'
import { HttpError, parseOr400 } from '../http.ts'
import { SkillService } from '../services/skills.ts'
import { generateSuites } from '../services/suiteGenerator.ts'
import { SuiteService } from '../services/suites.ts'

const generateBody = z.object({
  skill: z.string().min(1),
  cli: agentCli,
  request: z.string().max(8000).default(''),
  count: z.number().int().min(1).max(10).optional(),
})

export const SUITE_GEN_TIMEOUT_MS = 20 * 60_000

export function suiteRoutes(ctx: AppContext): Hono {
  const r = new Hono()
  const suites = new SuiteService(ctx.paths.testsuitesDir)
  const skills = new SkillService(ctx.paths.skillsDir)

  r.get('/', (c) => c.json(suites.list(c.req.query('skill') || undefined)))

  r.post('/generate', async (c) => {
    const body = parseOr400(generateBody, await c.req.json())
    if (!skills.exists(body.skill)) throw new HttpError(404, `Không có skill ${body.skill}`)
    const job = ctx.jobs.start('suite-gen', `Tạo test suite cho ${body.skill} bằng ${body.cli}`, (j) =>
      generateSuites(j, { agents: ctx.agents, skillDir: skills.dir(body.skill), suitesDir: ctx.paths.testsuitesDir, timeoutMs: SUITE_GEN_TIMEOUT_MS }, body),
    )
    return c.json(job, 202)
  })

  r.get('/:id', (c) => c.json(suites.detail(c.req.param('id'))))
  r.get('/:id/file', (c) => c.text(suites.readFile(c.req.param('id'), c.req.query('path') ?? '')))
  r.put('/:id', async (c) => c.json(suites.saveIndex(c.req.param('id'), await c.req.json())))
  r.delete('/:id', (c) => {
    suites.remove(c.req.param('id'))
    return c.json({ ok: true })
  })
  return r
}
