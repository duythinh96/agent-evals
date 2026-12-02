import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { jsonSchemas, validateTestCase, type AgentCli } from '@agent-evals/contracts'
import type { AgentRegistry } from '../agents/index.ts'
import type { JobContext } from '../jobs/jobManager.ts'

const GUIDE = new URL('../prompts/suite-guide.md', import.meta.url)
const EXAMPLE = new URL('../../../../packages/contracts/examples/testsuites/csv-summary-basic', import.meta.url)

export interface SuiteGenRequest {
  skill: string
  cli: AgentCli
  request: string
  count?: number
}

export interface SuiteGenResult {
  created: string[]
  invalid: { folder: string; errors: string[] }[]
  warnings: string[]
}

function buildPrompt(req: SuiteGenRequest, fixErrors?: SuiteGenResult['invalid']): string {
  if (fixErrors?.length) {
    return [
      'Some test cases you wrote in ./out are invalid. Fix them in place (edit the files under ./out) so they satisfy SCHEMA.json and GUIDE.md.',
      ...fixErrors.map((f) => `- out/${f.folder}: ${f.errors.join('; ')}`),
    ].join('\n')
  }
  return [
    `Create ${req.count ? `${req.count}` : '1 to 3'} test case folder(s) for the Agent Skill "${req.skill}".`,
    'The skill is in ./skill (read SKILL.md and its scripts/references first).',
    'Read ./GUIDE.md and ./SCHEMA.json, look at ./example/ for a complete case, then write each case to ./out/<skill>-<case>/.',
    'Write files only under ./out. Do not modify ./skill, ./example, GUIDE.md or SCHEMA.json.',
    '',
    'User request (may be in Vietnamese):',
    req.request.trim() || '(none — choose the most important cases yourself)',
    '',
    'When done, reply with one line per created folder.',
  ].join('\n')
}

/** Kiểm tra mọi out/<folder>/index.json; tạo workspace/ rỗng nếu index trỏ tới thư mục chưa có. */
export function validateOutput(outDir: string, skill: string): { valid: string[]; invalid: SuiteGenResult['invalid']; warnings: string[] } {
  const valid: string[] = []
  const invalid: SuiteGenResult['invalid'] = []
  const warnings: string[] = []
  if (!existsSync(outDir)) return { valid, invalid: [{ folder: '(out)', errors: ['Không có thư mục out/'] }], warnings }
  for (const e of readdirSync(outDir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue
    const idx = join(outDir, e.name, 'index.json')
    if (!existsSync(idx)) {
      invalid.push({ folder: e.name, errors: ['Thiếu index.json'] })
      continue
    }
    let json: unknown
    try {
      json = JSON.parse(readFileSync(idx, 'utf8'))
    } catch (err) {
      invalid.push({ folder: e.name, errors: [`index.json không phải JSON: ${(err as Error).message}`] })
      continue
    }
    const r = validateTestCase(json, e.name)
    if (!r.ok) {
      invalid.push({ folder: e.name, errors: r.errors })
      continue
    }
    if (r.value.skill !== skill) {
      invalid.push({ folder: e.name, errors: [`skill phải là "${skill}"`] })
      continue
    }
    const ws = join(outDir, e.name, r.value.workspace)
    if (existsSync(ws) && !statSync(ws).isDirectory()) {
      invalid.push({ folder: e.name, errors: [`${r.value.workspace} phải là thư mục, không phải tệp`] })
      continue
    }
    if (!existsSync(ws)) {
      mkdirSync(ws, { recursive: true })
      warnings.push(`${e.name}: chưa có ${r.value.workspace}/, đã tạo thư mục rỗng`)
    }
    valid.push(e.name)
  }
  if (valid.length === 0 && invalid.length === 0) invalid.push({ folder: '(out)', errors: ['Agent không tạo case nào trong out/'] })
  return { valid, invalid, warnings }
}

/** Chuyển case hợp lệ vào testsuites/; trùng tên thì đổi case thành `<case>-2`, `-3`… (giữ quy tắc thư mục = skill-case). */
export function moveIntoSuites(outDir: string, suitesDir: string, folders: string[]): string[] {
  mkdirSync(suitesDir, { recursive: true })
  const created: string[] = []
  for (const folder of folders) {
    const src = join(outDir, folder)
    const idxPath = join(src, 'index.json')
    const json = JSON.parse(readFileSync(idxPath, 'utf8')) as { skill: string; case: string }
    let caseName = json.case
    for (let n = 2; existsSync(join(suitesDir, `${json.skill}-${caseName}`)); n++) caseName = `${json.case}-${n}`
    if (caseName !== json.case) writeFileSync(idxPath, `${JSON.stringify({ ...json, case: caseName }, null, 2)}\n`)
    const id = `${json.skill}-${caseName}`
    renameSync(src, join(suitesDir, id))
    created.push(id)
  }
  return created
}

export async function generateSuites(
  job: JobContext,
  deps: { agents: AgentRegistry; skillDir: string; suitesDir: string; timeoutMs: number },
  req: SuiteGenRequest,
): Promise<SuiteGenResult> {
  const staging = join(job.dir, 'staging')
  const out = join(staging, 'out')
  mkdirSync(out, { recursive: true })
  cpSync(deps.skillDir, join(staging, 'skill'), { recursive: true })
  cpSync(EXAMPLE, join(staging, 'example', 'csv-summary-basic'), { recursive: true })
  writeFileSync(join(staging, 'GUIDE.md'), readFileSync(GUIDE, 'utf8'))
  writeFileSync(join(staging, 'SCHEMA.json'), JSON.stringify(jsonSchemas.testCase(), null, 2))

  const agent = deps.agents[req.cli]
  let invalid: SuiteGenResult['invalid'] | undefined
  let checked = validateOutput(out, req.skill)
  for (let attempt = 0; attempt < 2; attempt++) {
    job.progress(attempt, 2, attempt === 0 ? `${req.cli} đang tạo test suite…` : `${req.cli} đang sửa case lỗi…`)
    job.log(`$ ${req.cli} (lần ${attempt + 1})`)
    const r = await agent.run({
      cwd: staging,
      prompt: buildPrompt(req, invalid),
      mode: 'write',
      timeoutMs: deps.timeoutMs,
      signal: job.signal,
      rawLogFile: join(job.dir, `agent-${attempt + 1}.jsonl`),
      onEvent: (e) => job.log(`[${e.kind}] ${e.text}`),
    })
    if (job.signal.aborted) throw new Error('Đã hủy')
    if (!r.ok) throw new Error(r.error ?? `${req.cli} lỗi`)
    checked = validateOutput(out, req.skill)
    if (checked.invalid.length === 0) break
    invalid = checked.invalid
    for (const f of invalid) job.log(`✘ ${f.folder}: ${f.errors.join('; ')}`)
  }
  const created = moveIntoSuites(out, deps.suitesDir, checked.valid)
  for (const id of created) job.log(`✔ ${id}`)
  if (created.length === 0) throw new Error(`Không có case hợp lệ: ${checked.invalid.map((f) => `${f.folder}: ${f.errors.join('; ')}`).join(' | ')}`)
  job.progress(2, 2, `Đã tạo ${created.length} case`)
  return { created, invalid: checked.invalid, warnings: checked.warnings }
}
