import type { ProcessSpec, StepSpec } from '@agent-evals/contracts'
import { parseFrontmatter } from './frontmatter.ts'

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const base = (p: string) => p.split('/').pop() ?? p

/** Mục danh sách đánh số đầu tiên có ≥ 2 mục (ưu tiên mục dưới heading Steps/Workflow/Bước/Quy trình). */
export function numberedItems(body: string): string[] {
  const lines = body.split(/\r?\n/)
  const lists: { items: string[]; preferred: boolean }[] = []
  let current: string[] | null = null
  let preferred = false
  let inFence = false
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence
    if (inFence) continue
    const h = /^#{1,6}\s+(.*)$/.exec(line)
    if (h) {
      preferred = /step|workflow|process|procedure|bước|quy trình|cách làm/i.test(h[1]!)
      current = null
      continue
    }
    const m = /^(\d+)[.)]\s+(.*)$/.exec(line)
    if (m) {
      if (!current) {
        current = []
        lists.push({ items: current, preferred })
      }
      current.push(m[2]!.trim())
    } else if (current && /^\s{2,}\S/.test(line)) {
      current[current.length - 1] += ` ${line.trim()}`
    } else if (line.trim() !== '' && current) {
      current = null
    }
  }
  const ok = lists.filter((l) => l.items.length >= 2)
  return (ok.find((l) => l.preferred) ?? ok[0])?.items ?? []
}

/**
 * Các mục `## Step N` / `## Bước N`: văn bản của bước cộng lệnh trong code fence (mỗi dòng lệnh bọc trong `…`
 * để dùng chung mapStep). Chỉ trả về khi có ≥ 2 mục.
 */
export function headingSteps(body: string): string[] {
  const sections: string[][] = []
  let current: string[] | null = null
  let inFence = false
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (!inFence) {
      const h = /^#{1,6}\s+(?:step|bước)\s*\d+\b[:.)\s-]*(.*)$/i.exec(line)
      if (h) {
        current = h[1]?.trim() ? [h[1].trim()] : []
        sections.push(current)
        continue
      }
      if (/^#{1,6}\s/.test(line)) {
        current = null
        continue
      }
      if (current && line.trim()) current.push(line.trim())
    } else if (current && line.trim() && !line.includes('`')) {
      current.push(`\`${line.trim()}\``)
    }
  }
  return sections.length >= 2 ? sections.map((x) => x.join(' ')) : []
}

const REPLY = /^(reply|respond|answer|report|tell|confirm|summari[sz]e (?:the )?result|trả lời|báo lại|phản hồi)\b/i
const WRITE = /\b(write|save|create|output to|store|ghi|lưu|tạo)\b/i
const READ = /\b(read|open|load|consult|đọc|xem)\b/i
const RUN = /\b(run|execute|call|invoke|chạy|gọi)\b/i

/** Ánh xạ một bước văn bản sang tool call quan sát được; null nếu không xác định được. */
export function mapStep(text: string, index: number): StepSpec | 'skip' | null {
  const codes = [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]!)
  const id = `step-${index + 1}`
  const description = text.replace(/\s+/g, ' ').slice(0, 200)
  const script = codes.map((c) => /(?:^|[\s/])((?:scripts|bin|tools)\/[\w./-]+|[\w-]+\.(?:sh|mjs|js|cjs|py|rb|ts))\b/.exec(c)?.[1]).find(Boolean)
  if (script && (RUN.test(text) || codes.some((c) => /^(sh|bash|node|python3?|npx|npm|\.\/)/.test(c)))) {
    return { id, description, match: { tool: 'bash', argMatches: esc(base(script)) } }
  }
  const file = codes.find((c) => /^[\w./-]+\.[A-Za-z0-9]{1,6}$/.test(c) && !c.includes(' '))
  if (file && WRITE.test(text)) return { id, description, match: { tool: 'write|edit', argMatches: esc(base(file)) } }
  if (file && READ.test(text)) return { id, description, match: { tool: 'read', argMatches: esc(base(file)) } }
  const cmd = codes.find((c) => /^(sh|bash|node|python3?|npm|npx|git|rg|grep|jq|curl)\s/.test(c))
  if (cmd) return { id, description, match: { tool: 'bash', argMatches: esc(cmd.split(/\s+/).slice(0, 2).join(' ').replace(/<[^>]*>/g, '').trim()) } }
  if (REPLY.test(text.replace(/^\W+/, ''))) return 'skip'
  return null
}

/** Parse tất định; trả null khi không đủ chắc chắn (cần agent CLI). */
export function parseSteps(skillMd: string): ProcessSpec | null {
  const body = parseFrontmatter(skillMd)?.body ?? skillMd
  let items = numberedItems(body)
  if (items.length < 2) items = headingSteps(body)
  if (items.length < 2) return null
  const steps: StepSpec[] = []
  for (const [i, text] of items.entries()) {
    const s = mapStep(text, i)
    if (s === null) return null
    if (s !== 'skip') steps.push(s)
  }
  if (steps.length < 2) return null
  // Danh sách đánh số mặc định là có thứ tự, trừ khi skill nói rõ không cần.
  const anyOrder = /\b(any order|in no particular order|không cần theo thứ tự|thứ tự bất kỳ)\b/i.test(body)
  return { steps, order: anyOrder ? 'partial' : 'strict', forbidden: [] }
}
