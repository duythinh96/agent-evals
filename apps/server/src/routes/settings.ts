import { Hono } from 'hono'
import { z } from 'zod'
import { piConfigUpdate } from '@agent-evals/contracts'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildImage, readEnvJson, verifyConfig } from '@agent-evals/runner'
import type { AppContext } from '../context.ts'
import { HttpError, parseOr400 } from '../http.ts'
import { hostPiVersion, importFromHost, readPiConfig, readRunnerConfig, updatePiConfig } from '../services/piConfig.ts'

function stringLeaves(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v)
  else if (Array.isArray(v)) v.forEach((x) => stringLeaves(x, out))
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => stringLeaves(x, out))
  return out
}

/** Các giá trị bí mật đã biết (env.json, auth.json) để che khỏi log và kết quả job. */
function knownSecrets(dir: string): string[] {
  const values = Object.values(readEnvJson(dir))
  try {
    values.push(...stringLeaves(JSON.parse(readFileSync(join(dir, 'auth.json'), 'utf8'))))
  } catch {
    /* không có auth.json */
  }
  return [...new Set(values.filter((x) => x.length >= 4))].sort((a, b) => b.length - a.length)
}

export function redact(text: string, secrets: string[]): string {
  return secrets.reduce((acc, secret) => acc.split(secret).join('********'), text)
}

export function settingsRoutes(ctx: AppContext): Hono {
  const r = new Hono()
  const dir = ctx.paths.piConfigDir

  r.get('/', async (c) => {
    const view = readPiConfig(dir)
    const imageExists = await ctx.docker.imageExists(view.imageTag).catch(() => false)
    return c.json({ ...view, imageExists })
  })

  r.put('/', async (c) => {
    updatePiConfig(dir, parseOr400(piConfigUpdate, await c.req.json()))
    return c.json(readPiConfig(dir))
  })

  r.post('/import-host', async (c) => {
    const body = parseOr400(z.object({ includeAuth: z.boolean().default(false) }), await c.req.json().catch(() => ({})))
    const copied = await importFromHost(dir, ctx.hostPiDir, { includeAuth: body.includeAuth, piVersion: await hostPiVersion() })
    if (copied.length === 0) throw new HttpError(404, `Không thấy cấu hình Pi ở ${ctx.hostPiDir}`)
    return c.json({ copied, config: readPiConfig(dir) })
  })

  r.post('/build', async (c) => {
    const body = parseOr400(z.object({ noCache: z.boolean().default(false) }), await c.req.json().catch(() => ({})))
    const cfg = readRunnerConfig(dir)
    const job = ctx.jobs.start('image-build', 'Build image pi-runner', async (j) => {
      j.progress(0, 1, 'docker build')
      const res = await buildImage(ctx.docker, cfg, { onLine: j.log, signal: j.signal, noCache: body.noCache })
      if (!res.ok) throw new Error(`Build lỗi: ${res.error}`)
      j.progress(1, 1, 'Xong')
      return { tag: res.tag }
    })
    return c.json(job, 202)
  })

  r.post('/verify', async (c) => {
    const body = parseOr400(z.object({ probeModel: z.boolean().default(false) }), await c.req.json().catch(() => ({})))
    const cfg = readRunnerConfig(dir)
    const job = ctx.jobs.start('verify', 'Kiểm tra cấu hình Pi', async (j) => {
      const secrets = knownSecrets(dir)
      const res = await verifyConfig(ctx.docker, cfg, {
        piConfigDir: dir,
        probeModel: body.probeModel,
        signal: j.signal,
        onStep: (s) => j.log(redact(`${s.ok ? '✔' : '✘'} ${s.name}${s.command ? ` — ${s.command}` : ''}${s.exitCode != null && !s.ok ? ` (exit ${s.exitCode})` : ''}\n${s.output}`, secrets)),
      })
      const safe = { ...res, steps: res.steps.map((s) => ({ ...s, output: redact(s.output, secrets) })) }
      const failed = safe.steps.find((s) => !s.ok)
      if (failed) throw new Error(`Kiểm tra lỗi ở bước: ${failed.name}${failed.exitCode != null ? ` (exit ${failed.exitCode})` : ''}`)
      return safe
    })
    return c.json(job, 202)
  })

  return r
}
