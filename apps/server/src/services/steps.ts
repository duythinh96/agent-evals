import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { extractedSteps, skillSteps, type AgentCli, type SkillSteps } from '@agent-evals/contracts'
import { agentJson, type AgentRegistry, type AgentEvent } from '../agents/index.ts'
import type { Db } from '../db/open.ts'
import { HttpError } from '../http.ts'
import { jsonSchemas } from '@agent-evals/contracts'
import { hashDir, walkFiles } from './skills.ts'
import { parseSteps } from './stepsParser.ts'

const GUIDE = new URL('../prompts/steps-guide.md', import.meta.url)

export class StepsStore {
  constructor(private db: Db) {}

  get(skill: string, hash: string): SkillSteps | null {
    const r = this.db.prepare('SELECT data FROM skill_steps WHERE skill = ? AND skill_hash = ?').get(skill, hash) as { data: string } | undefined
    return r ? skillSteps.parse(JSON.parse(r.data)) : null
  }

  save(s: SkillSteps): SkillSteps {
    const v = skillSteps.parse(s)
    this.db
      .prepare('INSERT INTO skill_steps (skill, skill_hash, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(skill, skill_hash) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at')
      .run(v.skill, v.skillHash, JSON.stringify(v), new Date().toISOString())
    return v
  }
}

/** Trích bằng parser tất định; không được thì trả null. */
export function parseSkillSteps(skill: string, dir: string): SkillSteps | null {
  const parsed = parseSteps(readFileSync(join(dir, 'SKILL.md'), 'utf8'))
  return parsed ? { ...parsed, skill, skillHash: hashDir(dir), source: 'parsed', extractedAt: new Date().toISOString() } : null
}

/**
 * Agent hay escape thừa một lớp (`validate\\\\.sh` thay vì `validate\\.sh`). argsText là JSON của args,
 * gần như không bao giờ cần khớp dấu `\\` thật, nên gộp mọi chuỗi ≥ 2 dấu `\\` thành một.
 */
export function normalizeRegexes(raw: unknown): unknown {
  const fix = (s: unknown) => (typeof s === 'string' ? s.replace(/\\{2,}/g, '\\') : s)
  const walkSteps = (list: unknown) =>
    Array.isArray(list) ? list.map((st) => (st && typeof st === 'object' && 'match' in st ? { ...st, match: { ...(st as { match: object }).match, argMatches: fix((st as { match: { argMatches?: unknown } }).match.argMatches) } } : st)) : list
  if (!raw || typeof raw !== 'object') return raw
  const r = raw as { steps?: unknown; forbidden?: unknown }
  return { ...r, steps: walkSteps(r.steps), forbidden: walkSteps(r.forbidden) }
}

/** Nhờ Claude/Codex tách bước (chỉ đọc), validate theo schema `extractedSteps`. */
export async function extractStepsWithAgent(
  agents: AgentRegistry,
  cli: AgentCli,
  skill: string,
  dir: string,
  opts: { signal?: AbortSignal; onEvent?: (e: AgentEvent) => void; rawLogFile?: string; timeoutMs?: number } = {},
): Promise<SkillSteps> {
  const md = readFileSync(join(dir, 'SKILL.md'), 'utf8').slice(0, 30_000)
  const files = walkFiles(dir).map((f) => `- ${f.path}`).join('\n')
  const prompt = `${readFileSync(GUIDE, 'utf8')}\n\nSkill name: ${skill}\nFiles in the skill directory:\n${files}\n\n<SKILL.md>\n${md}\n</SKILL.md>`
  const r = await agents[cli].run({
    cwd: dir,
    prompt,
    mode: 'read',
    outputSchema: jsonSchemas.extractedSteps(),
    timeoutMs: opts.timeoutMs ?? 5 * 60_000,
    ...(opts.signal ? { signal: opts.signal } : {}),
    ...(opts.onEvent ? { onEvent: opts.onEvent } : {}),
    ...(opts.rawLogFile ? { rawLogFile: opts.rawLogFile } : {}),
  })
  if (!r.ok) throw new Error(r.error ?? `${cli} lỗi khi trích bước`)
  let raw: unknown
  try {
    raw = agentJson(r)
  } catch (e) {
    throw new Error(`${cli} không trả JSON bước: ${(e as Error).message}`)
  }
  const v = extractedSteps.safeParse(normalizeRegexes(raw))
  if (!v.success) throw new Error(`Bước do ${cli} trả về không hợp lệ: ${v.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
  return { ...v.data, skill, skillHash: hashDir(dir), source: cli, extractedAt: new Date().toISOString() }
}

/**
 * Bước process cho phiên bản skill hiện tại: cache → parser → agent CLI (nếu được phép).
 * Trả null khi không trích được (Process = N/A).
 */
export async function ensureSteps(
  db: Db,
  skill: string,
  dir: string,
  opts: { agents?: AgentRegistry; cli?: AgentCli; signal?: AbortSignal; log?: (s: string) => void } = {},
): Promise<SkillSteps | null> {
  const store = new StepsStore(db)
  const hash = hashDir(dir)
  const cached = store.get(skill, hash)
  if (cached) return cached
  const parsed = parseSkillSteps(skill, dir)
  if (parsed) return store.save(parsed)
  if (!opts.agents || !opts.cli) return null
  opts.log?.(`Trích bước process từ SKILL.md bằng ${opts.cli}…`)
  const extracted = await extractStepsWithAgent(opts.agents, opts.cli, skill, dir, {
    ...(opts.signal ? { signal: opts.signal } : {}),
    onEvent: (e) => opts.log?.(`[${e.kind}] ${e.text}`),
  })
  return store.save(extracted)
}

export function saveManualSteps(db: Db, skill: string, dir: string, body: unknown): SkillSteps {
  const v = extractedSteps.safeParse(body)
  if (!v.success) throw new HttpError(400, 'Bước không hợp lệ', v.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })))
  return new StepsStore(db).save({ ...v.data, skill, skillHash: hashDir(dir), source: 'manual', extractedAt: new Date().toISOString() })
}
