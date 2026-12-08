import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { runProcess } from '@agent-evals/runner'
import type { EvalRecord } from '@agent-evals/contracts'
import type { AppContext } from '../context.ts'
import { EvalRepo } from '../db/evalRepo.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { HttpError } from '../http.ts'
import type { JobContext } from '../jobs/jobManager.ts'
import { exportClaudeEvalCases } from './claudeEvalExport.ts'
import { SkillService, hashDir } from './skills.ts'
import { SuiteService } from './suites.ts'

export interface ClaudeEvalCliOptions {
  skillDir: string
  /** Thư mục làm việc của tiến trình: mọi tệp phụ (kể cả `evals/results`) rơi vào đây, không vào repo. */
  cwd: string
  jsonFile: string
  outputDir: string
  runs: number
  concurrency: number
  maxCostUsd: number
  model?: string
  timeoutMs: number
  signal: AbortSignal
  onLine: (line: string) => void
}

export interface ClaudeEvalCliResult {
  code: number | null
  stderr: string
  timedOut: boolean
  aborted: boolean
}

/** Cổng ra `claude plugin eval`; test thay bằng bản giả. */
export interface ClaudeEvalPort {
  /** Claude Code trên máy có lệnh `plugin eval` không. */
  supported(): Promise<boolean>
  run(o: ClaudeEvalCliOptions): Promise<ClaudeEvalCliResult>
}

export function claudeEvalArgs(o: ClaudeEvalCliOptions): string[] {
  const args = [
    'plugin',
    'eval',
    o.skillDir,
    '--json',
    o.jsonFile,
    '--output-dir',
    o.outputDir,
    '--report',
    join(o.outputDir, 'report.html'),
    // Không đẩy skill/prompt của người dùng lên claude.ai.
    '--no-publish',
    '--runs',
    String(o.runs),
    '-j',
    String(o.concurrency),
    '--max-cost-usd',
    String(o.maxCostUsd),
    // Exit code không biểu thị "skill kém": app tự đọc điểm.
    '--threshold',
    '0',
    '--trust-plugin',
  ]
  if (o.model) args.push('--model', o.model)
  return args
}

export const defaultClaudeEval: ClaudeEvalPort = {
  async supported() {
    const r = await runProcess('claude', ['plugin', 'eval', '--help'], { timeoutMs: 20_000 }).catch(() => null)
    return r?.code === 0 && /--no-publish/.test(r.stdout)
  },
  async run(o) {
    const r = await runProcess('claude', claudeEvalArgs(o), { cwd: o.cwd, timeoutMs: o.timeoutMs, signal: o.signal, onStdoutLine: o.onLine, onStderrLine: o.onLine })
    return { code: r.code, stderr: r.stderr, timedOut: r.timedOut, aborted: r.aborted }
  },
}

// Chỉ khai báo phần app dùng; trường lạ của CLI được bỏ qua để đổi phiên bản không làm hỏng parse.
const graderRun = z.object({ name: z.string(), passed: z.boolean().nullable().optional(), explanation: z.string().optional() })
const armRun = z.object({
  score: z.number().nullable().optional(),
  passed: z.boolean().nullable().optional(),
  turns: z.number().optional(),
  costUsd: z.number().optional(),
  judgeCostUsd: z.number().optional(),
  error: z.string().nullable().optional(),
  graders: z.array(graderRun).default([]),
})
const evalCase = z.object({
  name: z.string(),
  promptMarkdown: z.string().optional(),
  arms: z.object({ with: z.array(armRun).default([]), without: z.array(armRun).default([]) }).default({ with: [], without: [] }),
  aggregates: z
    .object({
      score: z.number().nullable().optional(),
      passRate: z.number().nullable().optional(),
      scoreWithout: z.number().nullable().optional(),
      delta: z.number().nullable().optional(),
    })
    .optional(),
})
export const claudeEvalResult = z.object({
  costUsd: z.number().optional(),
  partial: z.boolean().optional(),
  cases: z.array(evalCase).default([]),
})
export type ClaudeEvalResult = z.infer<typeof claudeEvalResult>

const clamp01 = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null)

/** Chuyển JSON của `claude plugin eval --json` thành record chung. */
export function parseClaudeEvalResult(raw: unknown, run: { id: string; skill: string }, createdAt = new Date().toISOString()): { records: EvalRecord[]; costUsd: number; partial: boolean } {
  const v = claudeEvalResult.parse(raw)
  const records = v.cases.map((c): EvalRecord => {
    const withRuns = c.arms.with
    const score = clamp01(c.aggregates?.score)
    const scoreWithout = clamp01(c.aggregates?.scoreWithout)
    const reasons = new Set<string>()
    for (const r of withRuns) {
      if (r.error) reasons.add(`lỗi khi chạy: ${r.error}`)
      for (const g of r.graders) if (g.passed === false) reasons.add(`${g.name}: ${g.explanation ?? 'không đạt'}`)
    }
    const cost = [...withRuns, ...c.arms.without].reduce((a, r) => a + (r.costUsd ?? 0) + (r.judgeCostUsd ?? 0), 0)
    const turns = withRuns.length ? withRuns.reduce((a, r) => a + (r.turns ?? 0), 0) / withRuns.length : undefined
    return {
      runId: run.id,
      skill: run.skill,
      source: 'claude-eval',
      case: c.name,
      passed: score === null ? null : (c.aggregates?.passRate ?? score) >= 1,
      score,
      scoreWithout,
      delta: score !== null && scoreWithout !== null ? Math.round((score - scoreWithout) * 1000) / 1000 : (c.aggregates?.delta ?? null),
      runs: withRuns.length,
      detail: { reasons: [...reasons].slice(0, 6), prompts: c.promptMarkdown ? [c.promptMarkdown] : [], costUsd: cost, ...(turns !== undefined ? { turns } : {}) },
      createdAt,
    }
  })
  return { records, costUsd: v.costUsd ?? records.reduce((a, r) => a + (r.detail.costUsd ?? 0), 0), partial: v.partial === true }
}

export interface ClaudeEvalOutcome {
  records: EvalRecord[]
  warnings: string[]
  costUsd: number
  partial: boolean
}

/**
 * Chạy `claude plugin eval` cho các suite của một run, chỉ để đánh giá: skill được sao vào thư mục tạm của job,
 * hash skill gốc được kiểm trước/sau, kết quả ghi vào bảng record chung (nguồn `claude-eval`).
 */
export async function runClaudeEvalForRun(ctx: AppContext, j: JobContext, runId: string): Promise<ClaudeEvalOutcome> {
  const runs = new RunsRepo(ctx.db)
  const run = runs.getRun(runId)
  if (!run) throw new HttpError(404, 'Không có run')
  const cfg = run.config.claudeEval ?? { enabled: true, runs: 1, maxCostUsd: 1 }
  const skills = new SkillService(ctx.paths.skillsDir)
  if (!skills.exists(run.skill)) throw new Error(`Skill ${run.skill} không còn trên máy`)
  if (!(await ctx.claudeEval.supported())) throw new Error('Claude Code trên máy không có lệnh `claude plugin eval` (cần bản mới hơn)')

  const suiteSvc = new SuiteService(ctx.paths.testsuitesDir)
  const suites = run.config.suites.map((id) => ({ id, testCase: suiteSvc.testCase(id), suiteDir: suiteSvc.dir(id) }))
  const skillDir = skills.dir(run.skill)
  const before = hashDir(skillDir)

  const exported = exportClaudeEvalCases({ skill: run.skill, skillDir, stagingRoot: join(j.dir, 'claude-eval'), suites })
  for (const w of exported.warnings) j.log(`⚠ ${w}`)
  if (exported.exported.length === 0) throw new Error('Không có case nào chuyển được sang Claude eval')

  const outputDir = join(j.dir, 'claude-eval-results')
  const jsonFile = join(j.dir, 'claude-eval-result.json')
  j.progress(0, exported.exported.length, `Claude eval: ${exported.exported.length} case, ${cfg.runs} lần/nhánh`)
  const r = await ctx.claudeEval.run({
    skillDir: exported.skillDir,
    cwd: j.dir,
    jsonFile,
    outputDir,
    runs: cfg.runs,
    concurrency: 1,
    maxCostUsd: cfg.maxCostUsd,
    ...(cfg.model ? { model: cfg.model } : {}),
    timeoutMs: Math.max(10, exported.exported.length) * 10 * 60_000,
    signal: j.signal,
    onLine: (line) => j.log(line),
  })
  if (r.aborted) throw new Error('Đã hủy Claude eval')
  if (r.timedOut) throw new Error('Claude eval hết thời gian')

  // Skill gốc không được đổi trong lúc chạy; nếu đổi thì kết quả không còn gắn với phiên bản đã chọn.
  if (hashDir(skillDir) !== before) throw new Error('Skill thay đổi trong lúc chạy Claude eval, bỏ kết quả')

  if (!existsSync(jsonFile)) throw new Error(`claude plugin eval không tạo kết quả (exit ${r.code}): ${r.stderr.slice(-300)}`)
  let parsed: ReturnType<typeof parseClaudeEvalResult>
  try {
    parsed = parseClaudeEvalResult(JSON.parse(readFileSync(jsonFile, 'utf8')), run)
  } catch (e) {
    throw new Error(`Kết quả Claude eval không đọc được: ${(e as Error).message}`)
  }
  const warnings = [...exported.warnings]
  // Exit 2 = chạm trần chi phí nhưng vẫn có kết quả một phần.
  if (parsed.partial || r.code === 2) warnings.push(`Claude eval chỉ chạy một phần (chạm trần chi phí $${cfg.maxCostUsd})`)
  new EvalRepo(ctx.db).replaceRecords(run.id, 'claude-eval', parsed.records)
  j.log(`Claude eval xong: ${parsed.records.length} case, chi phí $${parsed.costUsd.toFixed(3)}`)
  return { records: parsed.records, warnings, costUsd: parsed.costUsd, partial: parsed.partial }
}
