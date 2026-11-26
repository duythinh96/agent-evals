import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  agentCli,
  promptCategory,
  type GeneratedPrompt,
  type PromptSet,
  type RunConfig,
  type RunReport,
  type TestCase,
  type TrialResult,
} from '@agent-evals/contracts'
import { evaluateTrial, scoreRun } from '@agent-evals/evaluator'
import { imageTag } from '@agent-evals/runner'
import type { AppContext } from '../context.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { HttpError } from '../http.ts'
import type { JobContext } from '../jobs/jobManager.ts'
import { readRunnerConfig, readSettings } from './piConfig.ts'
import { generatePromptSet } from './promptGenerator.ts'
import { SkillService, hashDir } from './skills.ts'
import { ensureSteps } from './steps.ts'
import { SuiteService } from './suites.ts'

export const startRunBody = z.object({
  suites: z.array(z.string()).min(1, 'Chọn ít nhất một case'),
  categories: z.partialRecord(promptCategory, z.number().int().min(0).max(20)),
  repeats: z.number().int().min(1).max(10).default(1),
  generator: z.enum(['claude', 'codex', 'seed']),
  stepsExtractor: agentCli.optional(),
  model: z.string().optional(),
  concurrency: z.number().int().min(1).max(8).optional(),
})
export type StartRunBody = z.infer<typeof startRunBody>

interface PlannedTrial {
  suite: string
  testCase: TestCase
  prompt: GeneratedPrompt
  repeat: number
}

const now = () => new Date().toISOString()

/** Chạy `fn` cho từng phần tử với tối đa `limit` việc song song; dừng nhận việc mới khi signal hủy. */
export async function pool<T>(items: T[], limit: number, signal: AbortSignal, fn: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0
  const worker = async () => {
    while (!signal.aborted && next < items.length) {
      const i = next++
      await fn(items[i]!, i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

/**
 * Kiểm tra đầu vào rồi tạo một job `run` cho cả lô. Mỗi skill một runId (chung batchId).
 * Trả về job và danh sách run để UI theo dõi ngay.
 */
export function startRun(ctx: AppContext, body: StartRunBody) {
  const suites = new SuiteService(ctx.paths.testsuitesDir)
  const skills = new SkillService(ctx.paths.skillsDir)
  const repo = new RunsRepo(ctx.db)
  const total = Object.values(body.categories).reduce((a, n) => a + (n ?? 0), 0)
  if (total === 0) throw new HttpError(400, 'Chọn số prompt cho ít nhất một loại')

  const bySkill = new Map<string, { id: string; testCase: TestCase }[]>()
  for (const id of body.suites) {
    const tc = suites.testCase(id)
    if (!skills.exists(tc.skill)) throw new HttpError(404, `Suite ${id} dùng skill ${tc.skill} chưa upload`)
    bySkill.set(tc.skill, [...(bySkill.get(tc.skill) ?? []), { id, testCase: tc }])
  }

  const cfg = readRunnerConfig(ctx.paths.piConfigDir)
  const batchId = randomUUID()
  const runs: RunReport[] = [...bySkill.entries()].map(([skill, list]) => ({
    id: randomUUID(),
    batchId,
    skill,
    status: 'queued',
    config: {
      skill,
      suites: list.map((s) => s.id),
      categories: body.categories,
      repeats: body.repeats,
      generator: body.generator,
      ...(body.stepsExtractor ? { stepsExtractor: body.stepsExtractor } : {}),
      ...(body.model ? { model: body.model } : {}),
      concurrency: body.concurrency ?? cfg.concurrency,
    },
    env: null,
    scores: null,
    byCategory: {},
    bySuite: {},
    totals: null,
    createdAt: now(),
  }))

  const title = `TEST ${[...bySkill.keys()].join(', ')} (${body.suites.length} case)`
  const job = ctx.jobs.start('run', title, async (j) => {
    const results: { runId: string; status: string }[] = []
    for (const run of runs) {
      if (j.signal.aborted) {
        repo.saveRun({ ...run, status: 'cancelled', finishedAt: now() })
        continue
      }
      results.push({ runId: run.id, status: await executeRun(ctx, j, run, bySkill.get(run.skill)!) })
    }
    if (results.some((r) => r.status === 'failed')) throw new Error(`Có run lỗi: ${results.filter((r) => r.status === 'failed').map((r) => r.runId).join(', ')}`)
    return { batchId, runs: results }
  })
  for (const r of runs) repo.saveRun({ ...r, jobId: job.id })
  return { job, runs: runs.map((r) => ({ ...r, jobId: job.id })) }
}

async function executeRun(ctx: AppContext, j: JobContext, initial: RunReport, suites: { id: string; testCase: TestCase }[]): Promise<RunReport['status']> {
  const repo = new RunsRepo(ctx.db)
  const skills = new SkillService(ctx.paths.skillsDir)
  const suiteSvc = new SuiteService(ctx.paths.testsuitesDir)
  let run: RunReport = { ...initial, jobId: j.id, status: 'running' }
  const config: RunConfig = run.config
  repo.saveRun(run)
  ctx.activeRuns.add(run.id)
  const log = (s: string) => j.log(`[${run.skill}] ${s}`)
  const trials: TrialResult[] = []

  try {
    const cfg = { ...readRunnerConfig(ctx.paths.piConfigDir), ...(config.model ? { model: config.model } : {}) }
    const ping = await ctx.docker.ping()
    if (!ping.ok) throw new Error(`Docker không chạy: ${ping.error ?? ''}`)
    const tag = imageTag(cfg)
    if (!(await ctx.docker.imageExists(tag))) throw new Error(`Chưa có image ${tag}. Vào Settings → Build image.`)
    const meta = await ctx.imageMeta(ctx.docker, tag)
    const skillDir = skills.dir(run.skill)
    const settings = readSettings(ctx.paths.piConfigDir)
    const model = cfg.model ?? (settings.defaultModel ? `${String(settings.defaultProvider ?? '?')}/${String(settings.defaultModel)}` : undefined)

    j.progress(0, 1, `${run.skill}: chuẩn bị bước process`)
    const extractor = config.stepsExtractor ?? (config.generator !== 'seed' ? config.generator : undefined)
    const steps = await ensureSteps(ctx.db, run.skill, skillDir, { agents: ctx.agents, ...(extractor ? { cli: extractor } : {}), signal: j.signal, log }).catch((e: Error) => {
      log(`⚠ Không trích được bước process: ${e.message}`)
      return null
    })
    if (!steps) log('⚠ Không có bước process → tiêu chí Process = N/A')
    run = { ...run, env: { imageTag: tag, piVersion: meta.piVersion, ...(model ? { model } : {}), skillHash: hashDir(skillDir), ...(steps ? { stepsSource: steps.source } : {}) } }
    repo.saveRun(run)

    const planned: PlannedTrial[] = []
    for (const [i, s] of suites.entries()) {
      if (j.signal.aborted) break
      j.progress(i, suites.length, `${run.skill}: sinh prompt cho ${s.id} (${config.generator})`)
      const set: PromptSet = await generatePromptSet({
        skill: run.skill,
        skillDir,
        suite: s.id,
        suiteDir: suiteSvc.dir(s.id),
        testCase: s.testCase,
        counts: config.categories,
        generator: config.generator,
        agents: ctx.agents,
        workDir: j.dir,
        signal: j.signal,
        onEvent: (e) => log(`[${e.kind}] ${e.text}`),
      })
      repo.savePromptSet(run.id, set)
      for (const w of set.warnings) log(`⚠ ${s.id}: ${w}`)
      for (const p of set.prompts) {
        log(`prompt ${s.id}/${p.id}: ${p.text.slice(0, 120)}`)
        for (let r = 0; r < config.repeats; r++) planned.push({ suite: s.id, testCase: s.testCase, prompt: p, repeat: r })
      }
    }

    let done = 0
    j.progress(0, planned.length, `${run.skill}: chạy ${planned.length} trial`)
    await pool(planned, config.concurrency ?? cfg.concurrency, j.signal, async (t) => {
      const trialId = `${t.suite}__${t.prompt.id}__r${t.repeat + 1}`
      const outDir = join(ctx.paths.runsTmpDir, run.id, trialId)
      const r = await ctx.runTrial(ctx.docker, {
        runId: run.id,
        trialId,
        image: tag,
        imagePackages: meta.packages,
        cfg,
        piConfigDir: ctx.paths.piConfigDir,
        skillName: run.skill,
        skillDir,
        suiteDir: suiteSvc.dir(t.suite),
        testCase: t.testCase,
        prompt: t.prompt,
        outDir,
        signal: j.signal,
      })
      const result = evaluateTrial({
        trialId,
        runId: run.id,
        suite: t.suite,
        repeat: t.repeat,
        skill: run.skill,
        prompt: t.prompt,
        testCase: t.testCase,
        processSpec: steps,
        eventsJsonl: existsSync(r.eventsPath) ? readFileSync(r.eventsPath, 'utf8') : '',
        external: r.checks,
        status: r.status,
        ...(r.error ? { error: r.error } : {}),
        wallMs: r.wallMs,
        defaultBudget: cfg.defaultBudget,
      })
      trials.push(result)
      repo.saveTrial(run.skill, result)
      done++
      const mark = result.status !== 'ok' ? result.status : result.success === false ? 'fail' : 'ok'
      log(`${mark} ${trialId} trigger=${result.triggered ? 'yes' : 'no'} (${result.expectTrigger}) ${(result.durationMs / 1000).toFixed(1)}s`)
      j.progress(done, planned.length, `${run.skill}: ${done}/${planned.length} trial`)
    })

    const scoring = scoreRun(trials)
    const status = j.signal.aborted ? 'cancelled' : 'succeeded'
    // Model thật lấy từ log Pi (settings có thể bị Pi phân giải khác).
    const used = [...new Set(trials.map((t) => t.model).filter((m): m is string => !!m))]
    if (used.length && run.env) run = { ...run, env: { ...run.env, model: used.join(', ') } }
    run = { ...run, status, scores: scoring.scores, byCategory: scoring.byCategory, bySuite: scoring.bySuite, totals: scoring.totals, finishedAt: now() }
    repo.saveRun(run)
    log(`Xong: điểm ${scoring.scores.overall ?? 'N/A'} (${scoring.scores.grade ?? '-'})`)
    return status
  } catch (e) {
    const scoring = trials.length ? scoreRun(trials) : null
    const status = j.signal.aborted ? 'cancelled' : 'failed'
    run = {
      ...run,
      status,
      ...(scoring ? { scores: scoring.scores, byCategory: scoring.byCategory, bySuite: scoring.bySuite, totals: scoring.totals } : {}),
      error: (e as Error).message,
      finishedAt: now(),
    }
    repo.saveRun(run)
    log(`✘ ${(e as Error).message}`)
    return status
  } finally {
    ctx.activeRuns.delete(run.id)
  }
}
