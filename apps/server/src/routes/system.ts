import { Hono } from 'hono'
import { runProcess } from '@agent-evals/runner'
import type { AppContext } from '../context.ts'

async function version(cmd: string): Promise<string | null> {
  const r = await runProcess(cmd, ['--version'], { timeoutMs: 15_000 }).catch(() => null)
  return r?.code === 0 ? (r.stdout.trim().split('\n').at(-1) ?? null) : null
}

export function systemRoutes(ctx: AppContext): Hono {
  const r = new Hono()
  r.get('/', async (c) => {
    const [docker, pi, claude, codex] = await Promise.all([ctx.docker.ping(), version('pi'), version('claude'), version('codex')])
    // Claude eval cần `claude plugin eval` (Claude Code mới); UI khóa ô bật khi thiếu.
    const claudeEval = claude ? await ctx.claudeEval.supported() : false
    return c.json({ docker, cli: { pi, claude, codex }, claudeEval })
  })
  return r
}
