import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TestCase } from '@agent-evals/contracts'

export interface ExportedSuite {
  id: string
  testCase: TestCase
  /** Thư mục workspace của suite (có thể không tồn tại). */
  suiteDir: string
}

export interface ExportResult {
  /** Thư mục skill đã sao chép, có `evals/<case>/` bên trong; truyền cho `claude plugin eval`. */
  skillDir: string
  exported: string[]
  warnings: string[]
}

type Check = TestCase['expect']['success'][number]

const MAX_TIMEOUT_SEC = 600

/** Mô tả một check của app bằng lời để LLM judge của `claude plugin eval` chấm; null nếu không có tương đương. */
export function checkToGrader(check: Check): { text: string; weight: number } | null {
  const weight = check.optional ? 0.5 : 1
  switch (check.type) {
    case 'output_matches':
      return {
        weight,
        text: `The final answer ${check.negate ? 'does NOT contain text matching' : 'contains text matching'} the regular expression /${check.pattern}/ (multiline, dot matches newline). Check name: ${check.name}.`,
      }
    case 'judge':
      return { weight, text: check.rubric }
    default:
      return null
  }
}

const indent = (s: string) => s.split('\n').map((l) => `  ${l}`).join('\n')

/** Chuỗi một dòng an toàn cho front matter/markdown: bỏ dòng `---` để không đóng khối cấu hình sớm. */
const safeBody = (s: string) => s.replace(/^---+\s*$/gm, '— — —').trim()

/**
 * Sao chép skill vào `stagingRoot/<skill>` rồi dựng `evals/<case>/` từ các suite của app. Không bao giờ ghi vào thư mục skill gốc.
 * Case cần workspace (tệp đầu vào) bị bỏ vì chạy chúng cần `--scaffold` (bash của tác giả); check `command`/`file_*` bị bỏ vì
 * chạy trong container Pi, không có tương đương read-only.
 */
export function exportClaudeEvalCases(a: { skill: string; skillDir: string; stagingRoot: string; suites: ExportedSuite[] }): ExportResult {
  const skillDir = join(a.stagingRoot, a.skill)
  rmSync(skillDir, { recursive: true, force: true })
  mkdirSync(a.stagingRoot, { recursive: true })
  cpSync(a.skillDir, skillDir, { recursive: true })
  // Skill có sẵn evals/ của tác giả: để nguyên, case của app thêm vào cạnh (tên đã có tiền tố skill nên không đụng).
  const evalsDir = join(skillDir, 'evals')
  const warnings: string[] = []
  const exported: string[] = []

  for (const s of a.suites) {
    const ws = join(s.suiteDir, s.testCase.workspace)
    if (existsSync(ws) && readdirSync(ws).length > 0) {
      warnings.push(`${s.id}: bỏ qua vì cần workspace (tệp đầu vào), chạy được phải bật --scaffold`)
      continue
    }
    const graders: { text: string; weight: number }[] = []
    for (const c of s.testCase.expect.success) {
      const g = checkToGrader(c)
      if (g) graders.push(g)
      else warnings.push(`${s.id}: bỏ check "${c.name}" (${c.type}) vì không có tương đương trong Claude eval`)
    }
    const outcome = [s.testCase.description, s.testCase.promptGeneration?.notes].filter(Boolean).join('\n\n')
    if (graders.length === 0) graders.push({ weight: 1, text: outcome ? `The result matches this description: ${outcome}` : 'The response completes the task the prompt asks for.' })

    const dir = join(evalsDir, s.id)
    mkdirSync(join(dir, 'graders'), { recursive: true })
    const timeout = Math.min(s.testCase.limits.timeoutSec, MAX_TIMEOUT_SEC)
    writeFileSync(join(dir, 'prompt.md'), `---\ntags: [agent-evals]\nmax_turns: 20\ntimeout_seconds: ${timeout}\nallowed_tools: [Read, Glob, Grep, Skill]\n---\n\n${safeBody(s.testCase.prompt)}\n`)
    writeFileSync(join(dir, 'case.yaml'), `schema_version: "1.1"\nname: ${s.id}\nexpected_outcome: |\n${indent(outcome || 'The response completes the task the prompt asks for.')}\n`)
    graders.forEach((g, i) => {
      const name = `${String(i + 1).padStart(2, '0')}-check.md`
      writeFileSync(join(dir, 'graders', name), `---\ntype: llm\nfocus: trace\nweight: ${g.weight}\n---\n\n${safeBody(g.text)}\n`)
    })
    exported.push(s.id)
  }
  return { skillDir, exported, warnings }
}
