import { useState } from 'react'
import { Link } from 'react-router'
import { CATEGORY_LABEL } from '../categories.ts'
import { useApi } from '../hooks/useApi.ts'
import { when } from '../format.ts'
import { INSUFFICIENT_LABEL, OUTCOME_LABEL, compareScores, diffTrials, insufficientData, type CriterionKey, type Outcome } from '../reportLogic.ts'
import type { RunReport } from '../types.ts'
import type { RunDetail } from './RunProgress.tsx'

const LABEL: Record<CriterionKey | 'overall', string> = {
  overall: 'Điểm tổng',
  success: 'Thành công',
  process: 'Process',
  trigger: 'Trigger',
  robustness: 'Robustness',
  efficiency: 'Hiệu quả',
}
const num = (n: number | null) => (n === null ? 'N/A' : n.toFixed(1))

function OutcomeText({ o }: { o: Outcome | null }) {
  if (o === null) return <span className="muted">không có</span>
  return <span className={`badge ${o === 'ok' ? 'ok' : o === 'fail' ? 'bad' : o === 'infra' ? 'warn' : ''}`}>{OUTCOME_LABEL[o]}</span>
}

const runLabel = (r: RunReport) => `${when(r.createdAt)} · ${r.env?.model ?? '?'} · ${r.scores?.overall ?? (insufficientData(r) ? INSUFFICIENT_LABEL : '—')}`

/** So sánh hai run cùng skill: điểm 5 tiêu chí, hiệu số (B − A) và các trial có kết quả khác nhau. */
export function RunCompare({ skill, runs }: { skill: string; runs: RunReport[] }) {
  const finished = runs.filter((r) => r.status !== 'queued' && r.status !== 'running' && (r.totals?.trials ?? 0) > 0)
  const [a, setA] = useState(finished[1]?.id ?? '')
  const [b, setB] = useState(finished[0]?.id ?? '')
  const da = useApi<RunDetail>(a ? `/api/runs/${a}` : null)
  const db = useApi<RunDetail>(b ? `/api/runs/${b}` : null)
  if (finished.length < 2) return <p className="muted">Cần ít nhất 2 run đã xong để so sánh.</p>

  const select = (value: string, set: (v: string) => void, label: string) => (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {finished.map((r) => <option key={r.id} value={r.id}>{runLabel(r)}</option>)}
      </select>
    </label>
  )
  const ready = a && b && a !== b && da.data && db.data
  const ra = da.data?.run
  const rb = db.data?.run
  const notes: string[] = []
  if (ra && rb) {
    if (ra.env?.model !== rb.env?.model) notes.push('Hai run dùng model khác nhau.')
    if (ra.env?.skillHash !== rb.env?.skillHash) notes.push('Nội dung skill đã đổi giữa hai run (hash khác).')
  }
  const diffs = ready ? diffTrials(da.data!.trials, db.data!.trials) : []
  const samePrompts = diffs.length > 0 && diffs.every((d) => d.samePrompt)
  return (
    <div className="stack">
      <div className="filters">
        {select(a, setA, 'Run A (cũ hơn)')}
        {select(b, setB, 'Run B (mới hơn)')}
      </div>
      {a === b && <p className="muted">Chọn hai run khác nhau.</p>}
      {a !== b && !ready && <span className="spinner" />}
      {ready && ra && rb && (
        <>
          {notes.map((n) => <div key={n} className="notice">{n} Chênh lệch có thể do thay đổi này, không chỉ do chất lượng skill.</div>)}
          <table>
            <thead><tr><th>Tiêu chí</th><th>A</th><th>B</th><th>B − A</th></tr></thead>
            <tbody>
              {compareScores(ra.scores, rb.scores).map((r) => (
                <tr key={r.key}>
                  <td>{r.key === 'overall' ? <strong>{LABEL[r.key]}</strong> : LABEL[r.key]}</td>
                  <td>{num(r.a)}</td>
                  <td>{num(r.b)}</td>
                  <td className={r.diff === null ? 'muted' : `diff ${r.diff > 0 ? 'pos' : r.diff < 0 ? 'neg' : ''}`}>
                    {r.diff === null ? '—' : `${r.diff > 0 ? '+' : ''}${r.diff.toFixed(1)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <Link to={`/reports/${skill}/runs/${ra.id}`}>Mở run A</Link>
            <Link to={`/reports/${skill}/runs/${rb.id}`}>Mở run B</Link>
          </div>
          <h2 style={{ margin: '8px 0' }}>Trial khác kết quả ({diffs.length})</h2>
          {diffs.length > 0 && !samePrompts && <div className="notice">Một số prompt khác nhau giữa hai run (sinh lại), nên so sánh theo vị trí case/prompt chỉ mang tính tham khảo.</div>}
          {diffs.length === 0 ? (
            <p className="muted">Mọi trial có cùng kết quả ở hai run.</p>
          ) : (
            <table>
              <thead><tr><th>Trial</th><th>A</th><th>B</th><th></th></tr></thead>
              <tbody>
                {diffs.map((d) => (
                  <tr key={d.key}>
                    <td title={(d.a ?? d.b)?.prompt}>{d.key.replace(/^(.*?) · (\w+) /, (_m, s, c) => `${s} · ${CATEGORY_LABEL[c as keyof typeof CATEGORY_LABEL] ?? c} `)}</td>
                    <td><OutcomeText o={d.outcomeA} /></td>
                    <td><OutcomeText o={d.outcomeB} /></td>
                    <td>{d.a && d.b && !d.samePrompt && <span className="muted">prompt khác</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  )
}
