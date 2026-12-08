import type { EvalRecord, SummaryVerdict } from './types.ts'

export const VERDICT_INFO: Record<SummaryVerdict, { label: string; cls: 'ok' | 'warn' | 'bad' | ''; hint: string }> = {
  good: { label: 'Ổn', cls: 'ok', hint: 'Dùng được, không có điểm yếu lớn' },
  acceptable: { label: 'Dùng được, còn điểm yếu', cls: 'warn', hint: 'Có điểm yếu rõ nên sửa' },
  needs_work: { label: 'Cần sửa', cls: 'bad', hint: 'Một tiêu chí cốt lõi đang hỏng' },
  insufficient_data: { label: 'Chưa đủ dữ liệu', cls: '', hint: 'Chưa có trial chấm được' },
}

export interface RecordRow {
  case: string
  pi: EvalRecord | null
  claude: EvalRecord | null
}

/** Gộp record hai nguồn theo case để hiện cạnh nhau. Case Pi là id suite; case Claude eval cũng là id suite nên khớp trực tiếp. */
export function recordRows(records: EvalRecord[]): RecordRow[] {
  const rows = new Map<string, RecordRow>()
  for (const r of records) {
    const row = rows.get(r.case) ?? { case: r.case, pi: null, claude: null }
    if (r.source === 'pi') row.pi = r
    else row.claude = r
    rows.set(r.case, row)
  }
  return [...rows.values()].sort((a, b) => a.case.localeCompare(b.case))
}

export const scoreText = (r: EvalRecord | null | undefined) => (!r ? 'chưa chạy' : r.score === null ? 'không đủ dữ liệu' : `${Math.round(r.score * 100)}%`)

export const deltaText = (r: EvalRecord | null | undefined) => {
  if (!r || r.delta === null) return '—'
  const pts = Math.round(r.delta * 100)
  return `${pts > 0 ? '+' : ''}${pts} điểm`
}

/** Claude eval chạy mỗi case ở hai nhánh (có và không skill), mỗi nhánh `runs` lần, chưa kể lượt chấm của judge. */
export const claudeEvalExecutions = (cases: number, runs: number) => cases * runs * 2

type Summary = NonNullable<import('./types.ts').SkillSummaryRecord['summary']>

const bullets = (items: Summary['strengths']) =>
  items.length === 0 ? ['_Không có._'] : items.map((f) => `- ${f.text}${f.evidence.length ? `\n  - _Dẫn chứng:_ ${f.evidence.join('; ')}` : ''}`)

const quote = (s: string) => s.split('\n').map((l) => `> ${l}`).join('\n')

/** Summary dưới dạng markdown: nguồn duy nhất cho cả phần hiển thị lẫn tệp tải về. */
export function summaryToMarkdown(a: { skill: string; summary: Summary; score?: string | null; runDate?: string | null; model?: string | null; warnings?: string[] }): string {
  const s = a.summary
  const meta = [VERDICT_INFO[s.verdict].label, a.score ? `điểm ${a.score}` : null, a.runDate ? `run ${a.runDate}` : null, a.model].filter(Boolean).join(' · ')
  const out = [`# ${a.skill}`, '', `**${meta}**`, '', `> ${s.headline}`, '', s.scoreExplanation, '']
  const section = (title: string, items: Summary['strengths']) => out.push(`## ${title}`, '', ...bullets(items), '')
  section('Điểm mạnh', s.strengths)
  section('Điểm yếu', s.weaknesses)
  section('Thiếu sót', s.gaps)
  if (s.lowScoreAnalysis.length) {
    out.push('## Điểm thấp: nguyên nhân và cách sửa', '')
    for (const it of s.lowScoreAnalysis) {
      out.push(`### ${it.criterion}`, '', `${it.cause} _(độ tin cậy: ${it.confidence === 'high' ? 'cao' : it.confidence === 'low' ? 'thấp' : 'vừa'})_`, '')
      if (it.evidence.length) out.push(`_Dẫn chứng:_ ${it.evidence.join('; ')}`, '')
      if (it.skillMdQuote) out.push('**Câu cần xem lại trong SKILL.md**', '', quote(it.skillMdQuote), '')
      if (it.suggestedRewrite) out.push('**Gợi ý viết lại**', '', quote(it.suggestedRewrite), '')
    }
  }
  const notes = [...s.sourceNotes, ...(a.warnings ?? [])]
  if (notes.length) out.push('## Ghi chú về dữ liệu', '', ...notes.map((n) => `- ${n}`), '')
  return `${out.join('\n').trimEnd()}\n`
}
