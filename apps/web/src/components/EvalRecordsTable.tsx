import { useState } from 'react'
import { api } from '../api.ts'
import { useApi } from '../hooks/useApi.ts'
import { claudeEvalExecutions, deltaText, recordRows, scoreText } from '../summaryLogic.ts'
import type { EvalRecord } from '../types.ts'
import { JobPanel } from './JobPanel.tsx'

const delta = (r: EvalRecord | null) => (r && r.delta !== null ? (r.delta > 0 ? 'pos' : r.delta < 0 ? 'neg' : '') : '')

/** Bảng record chung của run: Pi và Claude eval cạnh nhau, cùng nút chạy Claude eval (chỉ đánh giá, không sửa skill). */
export function EvalRecordsTable({ runId, cases, onChanged }: { runId: string; cases: number; onChanged?: () => void }) {
  const { data, error, reload } = useApi<EvalRecord[]>(`/api/runs/${runId}/records`)
  const system = useApi<{ claudeEval?: boolean }>('/api/system')
  const [runs, setRuns] = useState(1)
  const [maxCost, setMaxCost] = useState(1)
  const [jobId, setJobId] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const rows = recordRows(data ?? [])
  const hasClaude = rows.some((r) => r.claude)
  const supported = system.data?.claudeEval === true

  const start = () => {
    setStartError(null)
    api<{ job: { id: string } }>(`/api/runs/${runId}/claude-eval`, { method: 'POST', json: { claudeEval: { enabled: true, runs, maxCostUsd: maxCost } } }).then(
      (r) => setJobId(r.job.id),
      (e: Error) => setStartError(e.message),
    )
  }

  return (
    <div className="stack">
      {error && <div className="error">{error}</div>}
      {!data ? (
        <span className="spinner" />
      ) : rows.length === 0 ? (
        <p className="muted">Chưa có bản ghi. Bản ghi Pi được tạo khi run xong (cùng bước tổng hợp summary).</p>
      ) : (
        <table>
          <thead>
            <tr><th>Case</th><th>Test thực tế (Pi)</th><th>Claude eval · có skill</th><th>Claude eval · không skill</th><th>Skill giúp được</th><th>Lý do trượt</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.case}>
                <td><strong>{r.case}</strong></td>
                <td>{scoreText(r.pi)}{r.pi?.detail.scoredTrials !== undefined && <div className="muted">{r.pi.detail.scoredTrials}/{r.pi.detail.totalTrials} trial chấm được</div>}</td>
                <td>{scoreText(r.claude)}</td>
                <td>{r.claude ? scoreText({ ...r.claude, score: r.claude.scoreWithout }) : 'chưa chạy'}</td>
                <td className={`diff ${delta(r.claude)}`}>{deltaText(r.claude)}</td>
                <td className="muted">{[...(r.pi?.detail.reasons ?? []), ...(r.claude?.detail.reasons ?? [])].slice(0, 4).join(' · ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="row">
        <label>Số lần mỗi nhánh<input type="number" min={1} max={5} value={runs} onChange={(e) => setRuns(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} style={{ width: 90 }} /></label>
        <label>Trần chi phí (USD)<input type="number" min={0.1} max={50} step={0.1} value={maxCost} onChange={(e) => setMaxCost(Math.max(0.1, Number(e.target.value) || 1))} style={{ width: 110 }} /></label>
        <button disabled={!supported || !!jobId} onClick={start} title={supported ? undefined : 'Claude Code trên máy không có `claude plugin eval`'}>
          {hasClaude ? 'Chạy lại Claude eval' : 'Chạy Claude eval'}
        </button>
        <span className="muted">
          ≈ {claudeEvalExecutions(cases, runs)} lượt chạy model (có + không skill) cộng lượt chấm; dừng khi chạm trần chi phí. Chỉ đánh giá, không sửa skill, không đưa báo cáo lên claude.ai.
        </span>
      </div>
      {!supported && system.data && <div className="notice">Claude Code trên máy không có lệnh <code>claude plugin eval</code> (cần bản mới hơn), nên chưa chạy được Claude eval.</div>}
      {startError && <div className="error">{startError}</div>}
      {jobId && <JobPanel jobId={jobId} onDone={() => { setJobId(null); void reload(); onChanged?.() }} />}
    </div>
  )
}
