import { useMemo, useState } from 'react'
import { CATEGORY_LABEL } from '../categories.ts'
import { pct, secs, usd } from '../format.ts'
import { OUTCOME_LABEL, buildGrid, cellKey, filterTrials, type CellState, type Outcome } from '../reportLogic.ts'
import type { BreakdownRow, PromptCategory, TrialResult } from '../types.ts'
import { OutcomeBadge, ProcessCell, SuccessCell, TrialStatus, TriggerCell } from './RunProgress.tsx'
import { TrialDrawer } from './TrialDrawer.tsx'

type Matrix = Record<string, Partial<Record<PromptCategory, BreakdownRow>>>

const STATE_LABEL: Record<CellState, string> = { ok: 'đạt', fail: 'có trượt', nodata: 'không đủ dữ liệu', cancelled: 'đã hủy' }

/**
 * Lưới case × loại prompt: mỗi ô tô màu theo đạt / trượt / lỗi hạ tầng (không đủ dữ liệu), lọc theo kết quả,
 * loại prompt và case; bấm ô hoặc dòng trial để mở ngăn chi tiết.
 */
export function ResultGrid({ skill, trials, matrix = {} }: { skill: string; trials: TrialResult[]; matrix?: Matrix }) {
  const grid = useMemo(() => buildGrid(trials), [trials])
  const [outcome, setOutcome] = useState<Outcome | ''>('')
  const [category, setCategory] = useState('')
  const [suite, setSuite] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const shown = filterTrials(trials, { outcome, category, suite })
  const opened = open ? trials.find((t) => t.trialId === open) : undefined
  const filtered = !!(outcome || category || suite)

  const pick = (s: string, c: string, cellTrials: TrialResult[]) => {
    setSuite(s)
    setCategory(c)
    if (cellTrials.length === 1) setOpen(cellTrials[0]!.trialId)
  }

  if (trials.length === 0) return <p className="muted">Chưa có trial.</p>
  return (
    <div className="stack">
      <div className="filters">
        <label>
          Kết quả
          <select value={outcome} onChange={(e) => setOutcome(e.target.value as Outcome | '')}>
            <option value="">Tất cả</option>
            {(Object.keys(OUTCOME_LABEL) as Outcome[]).map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}
          </select>
        </label>
        <label>
          Loại prompt
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Tất cả</option>
            {grid.categories.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </label>
        <label>
          Case
          <select value={suite} onChange={(e) => setSuite(e.target.value)}>
            <option value="">Tất cả</option>
            {grid.suites.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <button disabled={!filtered} onClick={() => { setOutcome(''); setCategory(''); setSuite('') }}>Xóa lọc</button>
        <span className="muted">{shown.length}/{trials.length} trial</span>
      </div>
      <div className="legend">
        <span className="badge ok">đạt</span>
        <span className="badge bad">có trượt</span>
        <span className="badge warn">lỗi hạ tầng (không đủ dữ liệu)</span>
        <span className="badge">đã hủy</span>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="grid-table">
          <thead>
            <tr><th>Case</th>{grid.categories.map((c) => <th key={c}>{CATEGORY_LABEL[c]}</th>)}</tr>
          </thead>
          <tbody>
            {grid.suites.map((s) => (
              <tr key={s}>
                <td>{s}</td>
                {grid.categories.map((c) => {
                  const cell = grid.cells.get(cellKey(s, c))
                  if (!cell) return <td key={c}><span className="cell none">—</span></td>
                  const m = matrix[s]?.[c]
                  const dim = !!outcome && cell[outcome] === 0
                  const parts = [cell.ok && `${cell.ok} đạt`, cell.fail && `${cell.fail} trượt`, cell.infra && `${cell.infra} lỗi hạ tầng`, cell.cancelled && `${cell.cancelled} hủy`].filter(Boolean)
                  return (
                    <td key={c}>
                      <button
                        className={`cell ${cell.state}${dim ? ' dim' : ''}${suite === s && category === c ? ' selected' : ''}`}
                        title={`${STATE_LABEL[cell.state]}${m ? ` · Success ${pct(m.success)} · Trigger đúng ${pct(m.triggerOk)} · Process ${pct(m.process)}` : ''}`}
                        onClick={() => pick(s, c, cell.trials)}
                      >
                        <b>{parts.join(' · ')}</b>
                        {m ? <span>S {pct(m.success)} · T {pct(m.triggerOk)} · P {pct(m.process)}</span> : <span>{STATE_LABEL[cell.state]}</span>}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <table>
        <thead>
          <tr><th>Case</th><th>Loại</th><th>Prompt</th><th>Kết quả</th><th>Trạng thái</th><th>Trigger</th><th>Success</th><th>Process</th><th>Tool</th><th>Thời gian</th><th>Chi phí</th></tr>
        </thead>
        <tbody>
          {shown.map((t) => (
            <tr key={t.trialId} className="clickable" onClick={() => setOpen(t.trialId)}>
              <td>{t.suite}{t.repeat > 0 && <span className="muted"> #{t.repeat + 1}</span>}</td>
              <td>{CATEGORY_LABEL[t.category]}</td>
              <td title={t.prompt}>{t.prompt.length > 60 ? `${t.prompt.slice(0, 60)}…` : t.prompt}</td>
              <td><OutcomeBadge t={t} /></td>
              <td><TrialStatus t={t} /></td>
              <td><TriggerCell t={t} /></td>
              <td><SuccessCell t={t} /></td>
              <td><ProcessCell t={t} /></td>
              <td>{t.toolCalls}</td>
              <td>{secs(t.durationMs)}</td>
              <td>{usd(t.usage.costUsd)}</td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={11} className="muted">Không có trial khớp bộ lọc.</td></tr>}
        </tbody>
      </table>
      {opened && <TrialDrawer trial={opened} skill={skill} onClose={() => setOpen(null)} />}
    </div>
  )
}
