import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CATEGORY_INFO,
  PROMPT_CATEGORIES,
  generatedPrompts,
  jsonSchemas,
  type AgentCli,
  type GeneratedPrompt,
  type PromptCategory,
  type PromptSet,
  type TestCase,
} from '@agent-evals/contracts'
import { agentJson, type AgentEvent, type AgentRegistry } from '../agents/index.ts'
import { walkFiles } from './skills.ts'

const GUIDE = new URL('../prompts/prompt-guide.md', import.meta.url)

export type CategoryCounts = Partial<Record<PromptCategory, number>>

export interface PromptGenInput {
  skill: string
  skillDir: string
  suite: string
  suiteDir: string
  testCase: TestCase
  counts: CategoryCounts
  generator: AgentCli | 'seed'
  agents?: AgentRegistry
  workDir: string
  signal?: AbortSignal
  onEvent?: (e: AgentEvent) => void
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

/** Loại được dùng cho case: theo số lượng người chọn, lọc theo `allowedCategories` của case nếu có. */
export function effectiveCounts(tc: TestCase, counts: CategoryCounts): CategoryCounts {
  const allowed = tc.promptGeneration?.allowedCategories
  const out: CategoryCounts = {}
  for (const c of PROMPT_CATEGORIES) {
    const n = counts[c] ?? 0
    if (n > 0 && (!allowed || allowed.includes(c))) out[c] = n
  }
  return out
}

/** Kiểm tra ràng buộc từng prompt; trả lý do loại bỏ hoặc null. */
export function rejectReason(skill: string, category: PromptCategory, text: string): string | null {
  const t = norm(text)
  const names = [skill, skill.replace(/-/g, ' ')]
  if ((category === 'paraphrase' || category === 'noisy' || category === 'vague') && names.some((n) => t.includes(n))) return `${category} không được nhắc tên skill`
  if (category !== 'explicit' && t.startsWith('/skill:')) return 'chỉ loại explicit được gọi /skill:'
  return null
}

function buildPrompt(i: PromptGenInput, want: CategoryCounts, seen: string[]): string {
  const md = readFileSync(join(i.skillDir, 'SKILL.md'), 'utf8').slice(0, 20_000)
  const ws = join(i.suiteDir, i.testCase.workspace)
  let files = ''
  try {
    files = walkFiles(ws).slice(0, 100).map((f) => `- ${f.path} (${f.size} bytes)`).join('\n')
  } catch {
    files = '(empty)'
  }
  const cats = Object.entries(want)
    .map(([c, n]) => `- ${c} × ${n}: ${CATEGORY_INFO[c as PromptCategory].guide}`)
    .join('\n')
  return [
    readFileSync(GUIDE, 'utf8'),
    `## Skill under test: ${i.skill}`,
    `<SKILL.md>\n${md}\n</SKILL.md>`,
    `## Test environment`,
    `Seed prompt: ${i.testCase.prompt}`,
    i.testCase.promptGeneration?.intent ? `User intent: ${i.testCase.promptGeneration.intent}` : '',
    i.testCase.promptGeneration?.notes ? `Notes: ${i.testCase.promptGeneration.notes}` : '',
    `Workspace files:\n${files || '(empty)'}`,
    `## Prompts to write`,
    cats,
    `For "explicit", start the text with "/skill:${i.skill} ".`,
    seen.length ? `Already have these (do not repeat):\n${seen.map((s) => `- ${s}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Bộ prompt mới cho một case. `seed`: chỉ dùng prompt gốc (canonical) và biến thể /skill: (explicit). */
/** Giữ nguyên khi đã gọi đúng `/skill:<name>` (hết chuỗi hoặc theo sau là khoảng trắng); ngược lại thêm tiền tố đúng. */
function normalizeExplicit(skill: string, text: string): string {
  const prefix = `/skill:${skill}`
  if (text === prefix || text.startsWith(`${prefix} `) || text.startsWith(`${prefix}\n`) || text.startsWith(`${prefix}\t`)) return text
  const other = /^\/skill:\S*\s*/.exec(text)
  return `${prefix} ${other ? text.slice(other[0].length) : text}`.trimEnd()
}

export async function generatePromptSet(i: PromptGenInput): Promise<PromptSet> {
  const want = effectiveCounts(i.testCase, i.counts)
  const warnings: string[] = []
  const prompts: GeneratedPrompt[] = []
  const add = (category: PromptCategory, text: string, workspaceOverride?: GeneratedPrompt['workspaceOverride']) => {
    const n = prompts.filter((p) => p.category === category).length
    prompts.push({ id: `${category}-${n + 1}`, category, text, expectTrigger: CATEGORY_INFO[category].expectTrigger, ...(workspaceOverride?.length ? { workspaceOverride } : {}) })
  }

  if (i.generator === 'seed') {
    add('canonical', i.testCase.prompt)
    if (want.explicit) add('explicit', `/skill:${i.skill} ${i.testCase.prompt}`)
    const skipped = Object.keys(want).filter((c) => c !== 'canonical' && c !== 'explicit')
    if (skipped.length) warnings.push(`Chế độ "chỉ prompt gốc" bỏ qua: ${skipped.join(', ')}`)
    return { suite: i.suite, generator: 'seed', prompts, warnings }
  }

  if (!i.agents) throw new Error('Thiếu agent CLI để sinh prompt')
  const seen = new Set<string>()
  let missing: CategoryCounts = { ...want }
  for (let attempt = 0; attempt < 2 && Object.keys(missing).length > 0; attempt++) {
    const r = await i.agents[i.generator].run({
      cwd: i.workDir,
      prompt: buildPrompt(i, missing, prompts.map((p) => p.text)),
      mode: 'read',
      outputSchema: jsonSchemas.generatedPrompts(),
      timeoutMs: 5 * 60_000,
      ...(i.signal ? { signal: i.signal } : {}),
      ...(i.onEvent ? { onEvent: i.onEvent } : {}),
      rawLogFile: join(i.workDir, `prompt-gen-${i.suite}-${attempt + 1}.jsonl`),
    })
    if (!r.ok) {
      if (i.signal?.aborted) throw new Error(r.error ?? 'Đã hủy')
      // Đã có prompt hợp lệ thì giữ lại và cảnh báo; chưa có gì thì báo lỗi như cũ.
      if (prompts.length === 0) throw new Error(r.error ?? `${i.generator} lỗi khi sinh prompt`)
      warnings.push(`Lần ${attempt + 1}: ${i.generator} lỗi (${(r.error ?? 'không rõ').slice(0, 200)})`)
      break
    }
    let parsed
    try {
      parsed = generatedPrompts.parse(agentJson(r))
    } catch (e) {
      warnings.push(`Lần ${attempt + 1}: JSON không hợp lệ (${(e as Error).message.slice(0, 200)})`)
      continue
    }
    for (const p of parsed.prompts) {
      const need = missing[p.category] ?? 0
      if (need <= 0) continue
      let text = p.text.trim()
      if (p.category === 'explicit') text = normalizeExplicit(i.skill, text)
      const why = rejectReason(i.skill, p.category, text)
      if (why) {
        warnings.push(`Bỏ prompt ${p.category}: ${why}`)
        continue
      }
      if (seen.has(norm(text))) continue
      seen.add(norm(text))
      add(p.category, text, p.category === 'edge_input' ? p.workspaceOverride : undefined)
      missing[p.category] = need - 1
    }
    missing = Object.fromEntries(Object.entries(missing).filter(([, n]) => (n ?? 0) > 0))
  }
  for (const [c, n] of Object.entries(missing)) warnings.push(`Thiếu ${n} prompt loại ${c}`)
  if (prompts.length === 0) throw new Error(`Không sinh được prompt nào cho ${i.suite}`)
  return { suite: i.suite, generator: i.generator, prompts, warnings }
}
