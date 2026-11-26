import { useState } from 'react'
import { CATEGORY_LABEL } from '../categories.ts'
import { gradeClass, pct, usd, when } from '../format.ts'
import type { BreakdownRow, CriterionScore, PromptCategory, Scores } from '../types.ts'

const CRITERIA: { key: keyof Scores['criteria']; label: string; weight: number; hint: string }[] = [
  { key: 'success', label: 'Thành công', weight: 35, hint: 'Trial cần skill mà mọi check đạt' },
  { key: 'process', label: 'Process', weight: 25, hint: 'Đúng thứ tự bước trong SKILL.md' },
  { key: 'trigger', label: 'Trigger', weight: 20, hint: 'Gọi khi cần, không gọi khi không cần' },
  { key: 'robustness', label: 'Robustness', weight: 10, hint: 'Prompt mơ hồ, sai chính tả, input lạ, ép bỏ bước' },
  { key: 'efficiency', label: 'Hiệu quả', weight: 10, hint: 'Token, chi phí, thời gian, tool call so với budget' },
]

function Meter({ value }: { value: number }) {
  return (
    <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, marginTop: 6 }} aria-hidden>
      <div style={{ width: `${Math.max(0, Math.min(100, value))}%`, height: '100%', background: 'var(--accent)', borderRadius: 3 }} />
    </div>
  )
}

function CriterionTile({ label, weight, hint, c }: { label: string; weight: number; hint: string; c: CriterionScore | null }) {
  return (
    <div className="stat" title={hint}>
      <div className="l">{label} · {weight}%</div>
      <div className="v">{c ? c.score.toFixed(1) : 'N/A'}</div>
      {c && <Meter value={c.score} />}
      <div className="l" style={{ marginTop: 4 }}>
        {c ? `n=${c.n}${c.ci ? ` · CI ${c.ci[0]}–${c.ci[1]}` : ''}` : 'không có dữ liệu'}
        {c?.detail && <div>{c.detail}</div>}
      </div>
    </div>
  )
}

/** Điểm tổng + 5 tiêu chí + chỉ số phụ. */
export function ScoreBoard({ scores, title }: { scores: Scores | null; title?: string }) {
  if (!scores) return <p className="muted">Chưa có điểm.</p>
  return (
    <div className="stack">
      {title && <strong>{title}</strong>}
      <div className="grid">
        <div className="stat">
          <div className="l">Điểm tổng</div>
          <div className="v">
            {scores.overall ?? 'N/A'} {scores.grade && <span className={`badge ${gradeClass(scores.grade)}`}>{scores.grade}</span>}
          </div>
          <div className="l">Success rate {pct(scores.successRate)} · Trigger rate {pct(scores.triggerRate)}</div>
          <div className="l">False positive {pct(scores.falsePositiveRate)} · Ổn định {pct(scores.consistency)}</div>
        </div>
        {CRITERIA.map((k) => <CriterionTile key={k.key} label={k.label} weight={k.weight} hint={k.hint} c={scores.criteria[k.key]} />)}
      </div>
    </div>
  )
}

export function BreakdownTable({ rows, label, keyLabel }: { rows: Record<string, BreakdownRow>; label: (k: string) => string; keyLabel: string }) {
  const entries = Object.entries(rows)
  if (entries.length === 0) return null
  return (
    <table>
      <thead>
        <tr><th>{keyLabel}</th><th>Trial</th><th>Success</th><th>Trigger đúng</th><th>Process</th><th>Chi phí</th></tr>
      </thead>
      <tbody>
        {entries.map(([k, r]) => (
          <tr key={k}>
            <td>{label(k)}</td>
            <td>{r.trials}</td>
            <td>{pct(r.success)}</td>
            <td>{pct(r.triggerOk)}</td>
            <td>{pct(r.process)}</td>
            <td>{usd(r.costUsd)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export const categoryLabel = (k: string) => CATEGORY_LABEL[k as PromptCategory] ?? k

export interface TrendPoint {
  runId: string
  createdAt: string
  overall: number | null
  grade: string | null
  skillHash: string | null
  model: string | null
}

/** Điểm tổng theo từng run (một series, trục 0–100), hover để xem chi tiết. */
export function TrendChart({ points, onSelect }: { points: TrendPoint[]; onSelect?: (runId: string) => void }) {
  const [hover, setHover] = useState<number | null>(null)
  const data = points.filter((p) => p.overall !== null)
  if (data.length < 2) return <p className="muted">Cần ít nhất 2 run đã xong để vẽ xu hướng.</p>
  const W = 640
  const H = 200
  const pad = { l: 36, r: 12, t: 12, b: 24 }
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / (data.length - 1)
  const y = (v: number) => pad.t + ((100 - v) * (H - pad.t - pad.b)) / 100
  const path = data.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.overall!).toFixed(1)}`).join(' ')
  const h = hover !== null ? data[hover] : null
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Điểm tổng qua các run">
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
            <text x={pad.l - 6} y={y(v) + 4} fontSize={11} textAnchor="end" fill="var(--muted)">{v}</text>
          </g>
        ))}
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--muted)" strokeDasharray="3 3" />}
        {data.map((p, i) => (
          <g key={p.runId} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => onSelect?.(p.runId)} style={{ cursor: onSelect ? 'pointer' : 'default' }}>
            <rect x={x(i) - 14} y={pad.t} width={28} height={H - pad.t - pad.b} fill="transparent" />
            <circle cx={x(i)} cy={y(p.overall!)} r={hover === i ? 6 : 4} fill="var(--accent)" stroke="var(--panel)" strokeWidth={2} />
          </g>
        ))}
        <text x={pad.l} y={H - 6} fontSize={11} fill="var(--muted)">{when(data[0]!.createdAt)}</text>
        <text x={W - pad.r} y={H - 6} fontSize={11} textAnchor="end" fill="var(--muted)">{when(data.at(-1)!.createdAt)}</text>
      </svg>
      {h && (
        <div className="panel" style={{ position: 'absolute', top: 0, right: 0, padding: 8, fontSize: 12, pointerEvents: 'none' }}>
          <strong>{h.overall} · {h.grade}</strong>
          <div>{when(h.createdAt)}</div>
          <div className="muted">skill {h.skillHash ?? '?'} · {h.model ?? '?'}</div>
        </div>
      )}
    </div>
  )
}
