import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { jsonSchemas, skillSummary, type AgentCli, type SkillSummaryPayload, type SkillSummaryRecord } from '@agent-evals/contracts'
import { agentJson } from '../agents/index.ts'
import type { AppContext } from '../context.ts'
import { EvalRepo } from '../db/evalRepo.ts'
import { RunsRepo } from '../db/runsRepo.ts'
import { HttpError } from '../http.ts'
import type { JobContext } from '../jobs/jobManager.ts'
import { runClaudeEvalForRun } from './claudeEval.ts'
import { projectPiRecords } from './evalRecords.ts'
import { SkillService, hashDir } from './skills.ts'
import { StepsStore } from './steps.ts'
import { buildSummaryInput, hasScorableData } from './summaryBuilder.ts'

const GUIDE = new URL('../prompts/summary-guide.md', import.meta.url)
const SUMMARY_TIMEOUT_MS = 10 * 60_000

const now = () => new Date().toISOString()
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * Trích dẫn SKILL.md phải có thật: agent hay diễn đạt lại. Trích dẫn không khớp bị bỏ và hạ độ tin cậy,
 * để UI không bao giờ hiện "câu sai" mà skill không có.
 */
export function verifyQuotes(summary: SkillSummaryPayload, skillMd: string): { summary: SkillSummaryPayload; warnings: string[] } {
  const haystack = normalize(skillMd)
  const warnings: string[] = []
  const lowScoreAnalysis = summary.lowScoreAnalysis.map((item) => {
    if (!item.skillMdQuote || haystack.includes(normalize(item.skillMdQuote))) return item
    warnings.push(`Bỏ trích dẫn không khớp SKILL.md (${item.criterion})`)
    const { skillMdQuote: _dropped, ...rest } = item
    return { ...rest, confidence: 'low' as const }
  })
  return { summary: { ...summary, lowScoreAnalysis }, warnings }
}

function insufficient(reason: string): SkillSummaryPayload {
  return {
    verdict: 'insufficient_data',
    headline: 'Chưa đủ dữ liệu để đánh giá skill này.',
    scoreExplanation: reason,
    strengths: [],
    weaknesses: [],
    gaps: [{ text: reason, evidence: [] }],
    lowScoreAnalysis: [],
    sourceNotes: [reason],
  }
}

interface GenerateArgs {
  runId: string
  cli: AgentCli
  workDir: string
  signal?: AbortSignal
  log?: (s: string) => void
  claudeEvalError?: string | null
}

/** Dựng INPUT.json, gọi agent chỉ đọc, kiểm tra và lưu summary. Luôn lưu một bản ghi (thành công hoặc lỗi). */
export async function generateSummary(ctx: AppContext, a: GenerateArgs): Promise<SkillSummaryRecord> {
  const runsRepo = new RunsRepo(ctx.db)
  const evalRepo = new EvalRepo(ctx.db)
  const run = runsRepo.getRun(a.runId)
  if (!run) throw new HttpError(404, 'Không có run')
  const base: SkillSummaryRecord = { id: randomUUID(), skill: run.skill, runId: run.id, status: 'running', generator: a.cli, summary: null, warnings: [], createdAt: now() }
  evalRepo.saveSummary(base)
  const log = a.log ?? (() => {})

  try {
    const skillDir = new SkillService(ctx.paths.skillsDir).dir(run.skill)
    const skillMd = readFileSync(join(skillDir, 'SKILL.md'), 'utf8')
    const input = buildSummaryInput({
      run,
      runs: runsRepo.listRuns({ skill: run.skill, limit: null }),
      trials: runsRepo.trials(run.id),
      allSkillTrials: runsRepo.trialsBySkill(run.skill),
      records: evalRepo.records(run.id),
      steps: new StepsStore(ctx.db).get(run.skill, hashDir(skillDir)),
      claudeEvalError: a.claudeEvalError ?? null,
    })

    if (!hasScorableData(input)) {
      log('Không có trial chấm được, bỏ qua agent')
      return evalRepo.saveSummary({ ...base, status: 'succeeded', generator: null, summary: insufficient('Mọi trial đều lỗi hạ tầng hoặc run chưa có dữ liệu chấm được.') })
    }

    const stage = join(a.workDir, 'summary')
    mkdirSync(stage, { recursive: true })
    cpSync(skillDir, join(stage, 'skill'), { recursive: true })
    writeFileSync(join(stage, 'INPUT.json'), JSON.stringify(input, null, 2))
    const guide = readFileSync(GUIDE, 'utf8')

    let lastErrors = ''
    for (let attempt = 0; attempt < 2; attempt++) {
      const prompt = attempt === 0 ? guide : `${guide}\n\nYour previous answer was rejected. Fix these problems and answer again:\n${lastErrors}`
      const r = await ctx.agents[a.cli].run({
        cwd: stage,
        prompt,
        mode: 'read',
        outputSchema: jsonSchemas.skillSummary(),
        timeoutMs: SUMMARY_TIMEOUT_MS,
        ...(a.signal ? { signal: a.signal } : {}),
        onEvent: (e) => log(`[${e.kind}] ${e.text}`),
        rawLogFile: join(a.workDir, `agent-summary-${attempt + 1}.jsonl`),
      })
      if (!r.ok) throw new Error(r.error ?? `${a.cli} lỗi khi viết summary`)
      let raw: unknown
      try {
        raw = agentJson(r)
      } catch (e) {
        lastErrors = `Not valid JSON: ${(e as Error).message}`
        continue
      }
      const v = skillSummary.safeParse(raw)
      if (!v.success) {
        lastErrors = v.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n')
        continue
      }
      const checked = verifyQuotes(v.data, skillMd)
      for (const w of checked.warnings) log(`⚠ ${w}`)
      return evalRepo.saveSummary({ ...base, status: 'succeeded', summary: checked.summary, warnings: checked.warnings })
    }
    throw new Error(`Summary do ${a.cli} trả về không hợp lệ: ${lastErrors}`)
  } catch (e) {
    const message = (e as Error).message
    log(`✘ ${message}`)
    return evalRepo.saveSummary({ ...base, status: 'failed', error: message })
  }
}

/**
 * Bước sau run: chiếu record Pi, (tùy chọn) Claude eval, rồi summary. Claude eval lỗi không chặn summary:
 * summary vẫn chạy với dữ liệu Pi và ghi rõ nguồn thiếu.
 */
export async function finalizeRun(ctx: AppContext, j: JobContext, runId: string, opts: { cli: AgentCli | null; claudeEval: boolean }): Promise<{ summaryId: string | null }> {
  const runsRepo = new RunsRepo(ctx.db)
  const evalRepo = new EvalRepo(ctx.db)
  const run = runsRepo.getRun(runId)
  if (!run) throw new HttpError(404, 'Không có run')
  const total = (opts.claudeEval ? 1 : 0) + (opts.cli ? 1 : 0) + 1
  let done = 0
  j.progress(done++, total, `${run.skill}: tổng hợp record Pi`)
  evalRepo.replaceRecords(run.id, 'pi', projectPiRecords(run, runsRepo.trials(run.id)))

  let claudeEvalError: string | null = null
  if (opts.claudeEval && !j.signal.aborted) {
    j.progress(done++, total, `${run.skill}: Claude eval`)
    try {
      await runClaudeEvalForRun(ctx, j, run.id)
    } catch (e) {
      claudeEvalError = (e as Error).message
      j.log(`⚠ Claude eval lỗi, vẫn tạo summary từ dữ liệu Pi: ${claudeEvalError}`)
    }
  }
  if (!opts.cli || j.signal.aborted) return { summaryId: null }
  j.progress(done, total, `${run.skill}: viết summary (${opts.cli})`)
  const rec = await generateSummary(ctx, { runId: run.id, cli: opts.cli, workDir: j.dir, signal: j.signal, log: (s) => j.log(s), claudeEvalError })
  if (rec.status === 'failed') throw new Error(rec.error ?? 'Tạo summary thất bại')
  return { summaryId: rec.id }
}

/** Xếp job `summary` cho một run vừa xong, theo cấu hình của run. Trả null khi cấu hình tắt cả hai bước. */
export function startPostRun(ctx: AppContext, runId: string) {
  const run = new RunsRepo(ctx.db).getRun(runId)
  if (!run) return null
  const cli = run.config.summaryCli === 'off' ? null : (run.config.summaryCli ?? 'claude')
  const claudeEval = run.config.claudeEval?.enabled === true
  if (!cli && !claudeEval) return null
  return ctx.jobs.start('summary', `SUMMARY ${run.skill}`, (j) => finalizeRun(ctx, j, run.id, { cli, claudeEval }))
}
