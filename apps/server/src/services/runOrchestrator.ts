import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  claudeEvalConfig,
  agentCli,
  promptCategory,
  piThinking,
  rateLimitSec,
  type GeneratedPrompt,
  type Job,
  type PromptSet,
  type RunConfig,
  type RunnerConfig,
  type RunReport,
  type TestCase,
  type TrialResult,
} from '@agent-evals/contracts'
import { evaluateTrial, scoreRun } from '@agent-evals/evaluator'
import { imageTag, type ImageMeta } from '@agent-evals/runner'
import type { AppContext } from '../context.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { HttpError } from '../http.ts'
import type { JobContext } from '../jobs/jobManager.ts'
import { readRunnerConfig, readSettings } from './piConfig.ts'
import { generatePromptSet } from './promptGenerator.ts'
import { SkillService, hashDir } from './skills.ts'
import { ensureSteps } from './steps.ts'
import { cleanupRun } from './maintenance.ts'
import { SuiteService } from './suites.ts'
import { startPostRun } from './summaryGenerator.ts'

export const startRunBody = z.object({
  suites: z.array(z.string()).min(1, 'Chọn ít nhất một case'),
  categories: z.partialRecord(promptCategory, z.number().int().min(0).max(20)),
  repeats: z.number().int().min(1).max(10).default(1),
  generator: z.enum(['claude', 'codex', 'seed']),
  stepsExtractor: agentCli.optional(),
  model: z.string().optional(),
  concurrency: z.number().int().min(1).max(8).optional(),
  /** Nghỉ sau mỗi test (giây): 10, 20, 30 hoặc 60; mặc định theo Settings. */
  rateLimitSec: rateLimitSec.optional(),
  /** Mức thinking của Pi cho lần chạy này; mặc định theo Settings. */
  thinking: piThinking.optional(),
  /** Dùng lại bộ prompt đã lưu của run này (không gọi CLI sinh prompt). */
  reusePromptsFrom: z.string().optional(),
  /** Nguồn đánh giá thứ hai (`claude plugin eval`); mặc định tắt vì tốn tiền. */
  claudeEval: claudeEvalConfig.optional(),
  /** CLI viết summary sau run; mặc định `claude`. */
  summaryCli: z.enum(['claude', 'codex', 'off']).optional(),
})
export type StartRunBody = z.infer<typeof startRunBody>

interface PlannedTrial {
  suite: string
  testCase: TestCase
  prompt: GeneratedPrompt
  repeat: number
}

const now = () => new Date().toISOString()

export type SleepFn = (ms: number, signal: AbortSignal) => Promise<void>

/** Ngủ `ms` mili giây, dừng sớm khi signal hủy. */
export const sleepMs: SleepFn = (ms, signal) =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
  })

/** Lỗi tạm thời của provider/proxy (429, 502, 503): không phải kết quả của skill nên chờ rồi chạy lại. */
export const isTransientError = (error?: string) =>
  !!error && /\b(429|502|503)\b|rate[ -]?limit|AGENT_RATE_LIMIT|bad gateway|service unavailable/i.test(error)

/** Chạy `fn` cho từng phần tử với tối đa `limit` việc song song; dừng nhận việc mới khi signal hủy. */
export async function pool<T>(
  items: T[],
  limit: number,
  signal: AbortSignal,
  fn: (item: T, index: number) => Promise<void>,
  opts: { delayMs?: number; sleep?: SleepFn } = {},
): Promise<void> {
  let next = 0
  let failed = false
  let firstError: unknown
  const worker = async () => {
    while (!failed && !signal.aborted && next < items.length) {
      const i = next++
      try {
        await fn(items[i]!, i)
        // Nghỉ giữa các trial của cùng worker để giảm áp lực lên provider.
        if (opts.delayMs && next < items.length && !signal.aborted) await (opts.sleep ?? sleepMs)(opts.delayMs, signal)
      } catch (e) {
        if (!failed) firstError = e
        failed = true
      }
    }
  }
  // Đợi mọi worker đang chạy kết thúc rồi mới báo lỗi, để không có trial nào ghi sau khi run đã chốt.
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  if (failed) throw firstError
}

const PI_EXT_REF = /pi-ext@([0-9a-f]{7,40})/

/** Commit pi-ext thật sự có trong image: ưu tiên package đã cài, sau đó lệnh cài trong cấu hình. */
export function piExtCommit(packages: unknown[], installCommands: string[]): string | undefined {
  for (const p of packages) {
    const m = PI_EXT_REF.exec(typeof p === 'string' ? p : JSON.stringify(p))
    if (m) return m[1]
  }
  for (const c of installCommands) {
    const m = PI_EXT_REF.exec(c)
    if (m) return m[1]
  }
  return undefined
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
  if (total === 0 && !body.reusePromptsFrom) throw new HttpError(400, 'Chọn số prompt cho ít nhất một loại')

  const bySkill = new Map<string, { id: string; testCase: TestCase }[]>()
  for (const id of body.suites) {
    const tc = suites.testCase(id)
    if (!skills.exists(tc.skill)) throw new HttpError(404, `Suite ${id} dùng skill ${tc.skill} chưa upload`)
    bySkill.set(tc.skill, [...(bySkill.get(tc.skill) ?? []), { id, testCase: tc }])
  }

  if (body.reusePromptsFrom) {
    const source = repo.getRun(body.reusePromptsFrom)
    if (!source) throw new HttpError(404, `Không có run nguồn ${body.reusePromptsFrom}`)
    const have = new Set(repo.promptSets(source.id).map((p) => p.suite))
    const missing = body.suites.filter((id) => !have.has(id))
    if (missing.length) throw new HttpError(400, `Run nguồn không có bộ prompt cho: ${missing.join(', ')}`)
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
      rateLimitSec: body.rateLimitSec ?? cfg.rateLimitSec,
      ...(body.thinking ? { thinking: body.thinking } : {}),
      ...(body.reusePromptsFrom ? { reusePromptsFrom: body.reusePromptsFrom } : {}),
      ...(body.claudeEval?.enabled ? { claudeEval: body.claudeEval } : {}),
      ...(body.summaryCli ? { summaryCli: body.summaryCli } : {}),
    },
    env: null,
    scores: null,
    byCategory: {},
    bySuite: {},
    totals: null,
    createdAt: now(),
  }))

  const title = `TEST ${[...bySkill.keys()].join(', ')} (${body.suites.length} case)`
  const started: { job?: Job } = {}
  const onSkipped = (status: Job['status'], reason: string) => {
    // Job bị hủy khi còn chờ: executeRun không bao giờ chạy, nên đóng trạng thái của từng run tại đây.
    for (const run of runs) repo.saveRun({ ...run, ...(started.job ? { jobId: started.job.id } : {}), status: status === 'cancelled' ? 'cancelled' : 'failed', error: reason, finishedAt: now() })
  }
  const job = ctx.jobs.start('run', title, async (j) => {
    const results: { runId: string; status: string }[] = []
    for (const run of runs) {
      if (j.signal.aborted) {
        repo.saveRun({ ...run, status: 'cancelled', finishedAt: now() })
        continue
      }
      results.push({ runId: run.id, status: await executeRun(ctx, j, run, bySkill.get(run.skill)!) })
    }
    // Bước sau run (record, Claude eval, summary) chạy ở job riêng để không giữ chỗ của job `run`.
    for (const r of results) if (r.status === 'succeeded') startPostRun(ctx, r.runId)
    if (results.some((r) => r.status === 'failed')) throw new Error(`Có run lỗi: ${results.filter((r) => r.status === 'failed').map((r) => r.runId).join(', ')}`)
    return { batchId, runs: results }
  }, onSkipped)
  started.job = job
  for (const r of runs) repo.saveRun({ ...r, jobId: job.id })
  return { job, runs: runs.map((r) => ({ ...r, jobId: job.id })) }
}

interface RunEnvironment {
  cfg: RunnerConfig
  tag: string
  meta: ImageMeta
  piExt: string | undefined
  skillDir: string
  model: string | undefined
  steps: Awaited<ReturnType<typeof ensureSteps>> | null
}

/** Kiểm tra Docker/image và chuẩn bị cấu hình, bước process: dùng chung cho run mới và chạy lại trial lỗi. */
async function prepareEnvironment(ctx: AppContext, j: JobContext, run: RunReport, config: RunConfig, log: (s: string) => void): Promise<RunEnvironment> {
  const skills = new SkillService(ctx.paths.skillsDir)
  const cfg = { ...readRunnerConfig(ctx.paths.piConfigDir), ...(config.model ? { model: config.model } : {}), ...(config.thinking ? { thinking: config.thinking } : {}) }
  const ping = await ctx.docker.ping()
  if (!ping.ok) throw new Error(`Docker không chạy: ${ping.error ?? ''}`)
  const tag = imageTag(cfg)
  if (!(await ctx.docker.imageExists(tag))) throw new Error(`Chưa có image ${tag}. Vào Settings → Build image.`)
  const meta = await ctx.imageMeta(ctx.docker, tag)
  const piExt = piExtCommit(meta.packages, cfg.installCommands)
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
  return { cfg, tag, meta, piExt, skillDir, model, steps }
}

const runEnvOf = (e: RunEnvironment): NonNullable<RunReport['env']> => ({
  imageTag: e.tag,
  piVersion: e.meta.piVersion,
  ...(e.model ? { model: e.model } : {}),
  skillHash: hashDir(e.skillDir),
  ...(e.piExt ? { piExtCommit: e.piExt } : {}),
  ...(e.steps ? { stepsSource: e.steps.source } : {}),
})

/** Chạy một trial (có thử lại lỗi tạm thời), chấm điểm và lưu. */
async function runPlanned(a: {
  ctx: AppContext
  j: JobContext
  run: RunReport
  env: RunEnvironment
  suiteSvc: SuiteService
  t: PlannedTrial
  waitFor: (sec: number, reason: string) => Promise<void>
  rateSec: number
  log: (s: string) => void
}): Promise<TrialResult> {
  const { ctx, j, run, env, suiteSvc, t, waitFor, rateSec, log } = a
  const { cfg } = env
  const trialId = `${t.suite}__${t.prompt.id}__r${t.repeat + 1}`
  const outDir = join(ctx.paths.runsTmpDir, run.id, trialId)
  const runOnce = () => ctx.runTrial(ctx.docker, {
    runId: run.id,
    trialId,
    image: env.tag,
    imagePackages: env.meta.packages,
    cfg,
    piConfigDir: ctx.paths.piConfigDir,
    skillName: run.skill,
    skillDir: env.skillDir,
    suiteDir: suiteSvc.dir(t.suite),
    testCase: t.testCase,
    prompt: t.prompt,
    outDir,
    signal: j.signal,
  })
  // Lỗi tạm thời (429/502/503): chưa tính là kết quả, chờ đúng số giây của mức đã chọn rồi chạy lại.
  let r = await runOnce()
  for (let attempt = 1; attempt <= cfg.transientRetries && r.status === 'error' && isTransientError(r.error) && !j.signal.aborted; attempt++) {
    log(`⏳ ${trialId}: lỗi tạm thời (${(r.error ?? '').slice(0, 80)}), chờ ${rateSec}s rồi thử lại (${attempt}/${cfg.transientRetries})`)
    await waitFor(rateSec, `Lỗi tạm thời, thử lại lần ${attempt}/${cfg.transientRetries}`)
    r = await runOnce()
  }
  const result = evaluateTrial({
    trialId,
    runId: run.id,
    suite: t.suite,
    repeat: t.repeat,
    skill: run.skill,
    prompt: t.prompt,
    testCase: t.testCase,
    processSpec: env.steps,
    eventsJsonl: existsSync(r.eventsPath) ? readFileSync(r.eventsPath, 'utf8') : '',
    external: r.checks,
    status: r.status,
    ...(r.error ? { error: r.error } : {}),
    wallMs: r.wallMs,
    defaultBudget: cfg.defaultBudget,
  })
  new RunsRepo(ctx.db).saveTrial(run.id, run.skill, result)
  const mark = result.status !== 'ok' ? result.status : result.success === false ? 'fail' : 'ok'
  log(`${mark} ${trialId} trigger=${result.triggered ? 'yes' : 'no'} (${result.expectTrigger}) ${(result.durationMs / 1000).toFixed(1)}s`)
  return result
}

/**
 * Chạy lại riêng các trial `error` của một run đã kết thúc: cùng bộ prompt đã lưu, cùng giới hạn tốc độ và
 * logic thử lại. Trial được ghi đè trong cùng run rồi tính lại điểm. Trả về job và run để UI theo dõi.
 */
export function rerunErrorTrials(ctx: AppContext, runId: string) {
  const repo = new RunsRepo(ctx.db)
  const skills = new SkillService(ctx.paths.skillsDir)
  const suiteSvc = new SuiteService(ctx.paths.testsuitesDir)
  const previous = repo.getRun(runId)
  if (!previous) throw new HttpError(404, 'Không có run')
  if (previous.status === 'running' || previous.status === 'queued') throw new HttpError(409, 'Run đang chạy')
  const failed = repo.trials(runId).filter((t) => t.status === 'error')
  if (failed.length === 0) throw new HttpError(400, 'Run không có trial lỗi để chạy lại')
  if (!skills.exists(previous.skill)) throw new HttpError(404, `Skill ${previous.skill} chưa upload`)
  const promptSets = new Map(repo.promptSets(runId).map((p) => [p.suite, p]))
  const planned: PlannedTrial[] = failed.map((t) => {
    const prompt = promptSets.get(t.suite)?.prompts.find((p) => p.id === t.promptId)
    if (!prompt) throw new HttpError(409, `Không còn bộ prompt đã lưu cho ${t.suite}/${t.promptId}`)
    return { suite: t.suite, testCase: suiteSvc.testCase(t.suite), prompt, repeat: t.repeat }
  })

  const restore = (reason?: string) => repo.saveRun({ ...previous, ...(reason ? { error: reason } : {}) })
  const job = ctx.jobs.start('run', `RERUN ${previous.skill} (${planned.length} trial lỗi)`, async (j) => {
    let run: RunReport = { ...previous, jobId: j.id, status: 'running' }
    delete run.error
    delete run.finishedAt
    repo.saveRun(run)
    ctx.activeRuns.add(run.id)
    const log = (s: string) => j.log(`[${run.skill}] ${s}`)
    try {
      const env = await prepareEnvironment(ctx, j, run, run.config, log)
      const rateSec = run.config.rateLimitSec ?? env.cfg.rateLimitSec
      const sleep = ctx.sleep ?? sleepMs
      let done = 0
      j.progress(0, planned.length, `${run.skill}: chạy lại ${planned.length} trial lỗi`)
      const waitFor = async (sec: number, reason: string) => {
        j.progress(done, planned.length, reason, { until: new Date(Date.now() + sec * 1000).toISOString(), reason })
        await sleep(sec * 1000, j.signal)
        j.progress(done, planned.length, `${run.skill}: ${done}/${planned.length} trial`)
      }
      await pool(planned, run.config.concurrency ?? env.cfg.concurrency, j.signal, async (t) => {
        await runPlanned({ ctx, j, run, env, suiteSvc, t, waitFor, rateSec, log })
        done++
        j.progress(done, planned.length, `${run.skill}: ${done}/${planned.length} trial`)
      }, { delayMs: rateSec * 1000, sleep: (ms) => waitFor(ms / 1000, `Nghỉ ${rateSec}s trước test tiếp theo`) })

      const scoring = scoreRun(repo.trials(run.id))
      const used = [...new Set(repo.trials(run.id).map((t) => t.model).filter((m): m is string => !!m))]
      const env2 = run.env ? { ...run.env, ...(used.length ? { model: used.join(', ') } : {}) } : run.env
      // Bị hủy giữa chừng: giữ trạng thái cũ của run (các trial chưa chạy lại vẫn là lỗi).
      run = { ...run, ...(env2 ? { env: env2 } : {}), status: j.signal.aborted ? previous.status : 'succeeded', scores: scoring.scores, byCategory: scoring.byCategory, bySuite: scoring.bySuite, totals: scoring.totals, finishedAt: now() }
      repo.saveRun(run)
      log(`Xong chạy lại: điểm ${scoring.scores.overall ?? 'N/A'} (${scoring.scores.grade ?? '-'})`)
      if (!j.signal.aborted) startPostRun(ctx, run.id)
    } catch (e) {
      log(`✘ ${(e as Error).message}`)
      restore((e as Error).message)
      throw e
    } finally {
      ctx.activeRuns.delete(run.id)
      await cleanupRun(ctx, run.id)
    }
  }, (_status, reason) => restore(reason))
  repo.saveRun({ ...previous, jobId: job.id, status: 'queued' })
  return { job, run: { ...previous, jobId: job.id, status: 'queued' as const } }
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
    const env = await prepareEnvironment(ctx, j, run, config, log)
    const { cfg, tag, skillDir, steps } = env
    run = { ...run, env: runEnvOf(env) }
    repo.saveRun(run)

    const planned: PlannedTrial[] = []
    for (const [i, s] of suites.entries()) {
      if (j.signal.aborted) break
      j.progress(i, suites.length, `${run.skill}: sinh prompt cho ${s.id} (${config.generator})`)
      const reused = config.reusePromptsFrom ? repo.promptSets(config.reusePromptsFrom).find((p) => p.suite === s.id) : undefined
      if (config.reusePromptsFrom && !reused) throw new Error(`Run nguồn ${config.reusePromptsFrom} không có bộ prompt cho ${s.id}`)
      const set: PromptSet = reused
        ? { ...reused, generator: 'reuse', warnings: [...reused.warnings, `Dùng lại bộ prompt của run ${config.reusePromptsFrom}`] }
        : await generatePromptSet({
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
        log(`prompt ${s.id}/${p.id}: ${p.text}`)
        for (let r = 0; r < config.repeats; r++) planned.push({ suite: s.id, testCase: s.testCase, prompt: p, repeat: r })
      }
    }

    let done = 0
    j.progress(0, planned.length, `${run.skill}: chạy ${planned.length} trial`)
    const rateSec = config.rateLimitSec ?? cfg.rateLimitSec
    const sleep = ctx.sleep ?? sleepMs
    // Chờ có hiển thị: tiến độ job mang thời điểm kết thúc để UI đếm ngược.
    const waitFor = async (sec: number, reason: string) => {
      j.progress(done, planned.length, reason, { until: new Date(Date.now() + sec * 1000).toISOString(), reason })
      await sleep(sec * 1000, j.signal)
      j.progress(done, planned.length, `${run.skill}: ${done}/${planned.length} trial`)
    }
    await pool(planned, config.concurrency ?? cfg.concurrency, j.signal, async (t) => {
      const result = await runPlanned({ ctx, j, run, env, suiteSvc, t, waitFor, rateSec, log })
      trials.push(result)
      done++
      j.progress(done, planned.length, `${run.skill}: ${done}/${planned.length} trial`)
    }, { delayMs: rateSec * 1000, sleep: (ms, signal) => waitFor(ms / 1000, `Nghỉ ${rateSec}s trước test tiếp theo`) })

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
    await cleanupRun(ctx, run.id)
  }
}
