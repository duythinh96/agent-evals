import { useState } from 'react'
import { CATEGORY_LABEL } from '../categories.ts'
import { gradeClass, pct, usd, when } from '../format.ts'
import { UNKNOWN, groupTrend, trendModels } from './trendGroups.ts'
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
            {scores.overall ?? <span style={{ fontSize: 15 }}>Không đủ dữ liệu</span>} {scores.grade && <span className={`badge ${gradeClass(scores.grade)}`}>{scores.grade}</span>}
          </div>
          {scores.overall === null && <div className="l">Mọi trial gặp lỗi hạ tầng nên chưa chấm được; không tính là hạng F.</div>}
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

const SERIES_COLORS = ['var(--accent)', '#d97706', '#0d9488', '#9333ea', '#dc2626', '#2563eb']

/**
 * Điểm tổng theo run, một đường cho mỗi (model, skill hash): đổi model hoặc nội dung skill không bị
 * nối thành một đường như thể chất lượng đổi giữa hai run tương đương. Có bộ lọc model.
 */
export function TrendChart({ points, onSelect }: { points: TrendPoint[]; onSelect?: (runId: string) => void }) {
  const [hover, setHover] = useState<{ s: number; i: number } | null>(null)
  const [model, setModel] = useState<string | null>(null)
  const models = trendModels(points)
  const series = groupTrend(points, model)
  const all = series.flatMap((s) => s.points).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const filter =
    models.length > 1 ? (
      <label style={{ flexDirection: 'row', alignItems: 'center' }}>
        Model&nbsp;
        <select value={model ?? ''} onChange={(e) => setModel(e.target.value || null)}>
          <option value="">Tất cả</option>
          {models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
    ) : null
  if (all.length < 2) return <div className="stack">{filter}<p className="muted">Cần ít nhất 2 run đã xong để vẽ xu hướng.</p></div>
  const W = 640
  const H = 200
  const pad = { l: 36, r: 12, t: 12, b: 24 }
  const x = (p: TrendPoint) => pad.l + (all.indexOf(p) * (W - pad.l - pad.r)) / (all.length - 1)
  const y = (v: number) => pad.t + ((100 - v) * (H - pad.t - pad.b)) / 100
  const h = hover ? series[hover.s]?.points[hover.i] : null
  return (
    <div className="stack" style={{ position: 'relative' }}>
      {filter}
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Điểm tổng qua các run, tách theo model và phiên bản skill">
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
            <text x={pad.l - 6} y={y(v) + 4} fontSize={11} textAnchor="end" fill="var(--muted)">{v}</text>
          </g>
        ))}
        {series.map((s, si) => {
          const color = SERIES_COLORS[si % SERIES_COLORS.length]
          const path = s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)},${y(p.overall!).toFixed(1)}`).join(' ')
          return (
            <g key={s.key}>
              {s.points.length > 1 && <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />}
              {s.points.map((p, i) => (
                <g key={p.runId} onMouseEnter={() => setHover({ s: si, i })} onMouseLeave={() => setHover(null)} onClick={() => onSelect?.(p.runId)} style={{ cursor: onSelect ? 'pointer' : 'default' }}>
                  <circle cx={x(p)} cy={y(p.overall!)} r={hover?.s === si && hover.i === i ? 6 : 4} fill={color} stroke="var(--panel)" strokeWidth={2} />
                </g>
              ))}
            </g>
          )
        })}
        <text x={pad.l} y={H - 6} fontSize={11} fill="var(--muted)">{when(all[0]!.createdAt)}</text>
        <text x={W - pad.r} y={H - 6} fontSize={11} textAnchor="end" fill="var(--muted)">{when(all.at(-1)!.createdAt)}</text>
      </svg>
      <div className="row muted" style={{ fontSize: 12 }}>
        {series.map((s, si) => (
          <span key={s.key}><span style={{ color: SERIES_COLORS[si % SERIES_COLORS.length] }}>●</span> {s.model} · skill {s.skillHash} ({s.points.length} run)</span>
        ))}
      </div>
      {h && (
        <div className="panel" style={{ position: 'absolute', top: 0, right: 0, padding: 8, fontSize: 12, pointerEvents: 'none' }}>
          <strong>{h.overall} · {h.grade}</strong>
          <div>{when(h.createdAt)}</div>
          <div className="muted">skill {h.skillHash ?? UNKNOWN} · {h.model ?? UNKNOWN}</div>
        </div>
      )}
    </div>
  )
}
