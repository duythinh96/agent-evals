import { Link } from 'react-router'
import { api } from '../api.ts'
import { CATEGORY_LABEL } from '../categories.ts'
import { gradeClass, secs, usd } from '../format.ts'
import { useApi } from '../hooks/useApi.ts'
import type { PromptSet, RunReport, TrialResult } from '../types.ts'
import { JobPanel, statusBadge } from './JobPanel.tsx'

export interface RunDetail {
  run: RunReport
  promptSets: PromptSet[]
  trials: TrialResult[]
}

export function TriggerCell({ t }: { t: TrialResult }) {
  if (t.expectTrigger === 'n/a' || t.expectTrigger === 'either') return <span className="muted">{t.triggered ? 'có' : 'không'}</span>
  const ok = t.triggered === (t.expectTrigger === 'must')
  return <span className={`badge ${ok ? 'ok' : 'bad'}`}>{t.triggered ? 'có' : 'không'}</span>
}

/** Prompt "không được gọi skill" không có khái niệm thành công/process: chỉ chấm trigger. */
export const notApplicable = (t: TrialResult) => t.expectTrigger === 'must_not'

export function ProcessCell({ t }: { t: TrialResult }) {
  if (notApplicable(t) || !t.process) return <span className="muted">—</span>
  return <>{Math.round(t.process.score * 100)}%</>
}

export function SuccessCell({ t }: { t: TrialResult }) {
  if (notApplicable(t)) return <span className="muted" title="Loại prompt này chỉ chấm trigger">không áp dụng</span>
  if (t.success === null) return <span className="muted">—</span>
  return <span className={`badge ${t.success ? 'ok' : 'bad'}`}>{t.success ? 'đạt' : 'trượt'}</span>
}

export function TrialStatus({ t }: { t: TrialResult }) {
  return <span className={`badge ${t.status === 'ok' ? 'ok' : t.status === 'cancelled' ? 'warn' : 'bad'}`}>{t.status}</span>
}

/** Tiến độ một run: tự làm mới mỗi 2,5 giây khi đang chạy; bảng trial cập nhật dần. */
export function RunProgress({ runId }: { runId: string }) {
  const { data, reload } = useApi<RunDetail>(`/api/runs/${runId}`)
  const running = data?.run.status === 'running' || data?.run.status === 'queued'
  const live = useApi<RunDetail>(running ? `/api/runs/${runId}` : null, 2500)
  const detail = live.data ?? data
  if (!detail) return <span className="spinner" />
  const { run, trials, promptSets } = detail
  const isRunning = run.status === 'running' || run.status === 'queued'
  const planned = promptSets.reduce((a, s) => a + s.prompts.length, 0) * run.config.repeats
  return (
    <div className="panel stack">
      <div className="row">
        <strong>{run.skill}</strong>
        {statusBadge(run.status)}
        <span className="muted">{trials.length}/{planned || '?'} trial</span>
        {run.scores?.grade && <span className={`badge ${gradeClass(run.scores.grade)}`}>{run.scores.overall} · {run.scores.grade}</span>}
        <span className="grow" />
        <Link to={`/reports/${run.skill}/runs/${run.id}`}>Report</Link>
        {isRunning && <button className="danger" onClick={() => void api(`/api/runs/${run.id}/cancel`, { method: 'POST' }).then(reload)}>Hủy</button>}
      </div>
      {run.error && <div className="error">{run.error}</div>}
      {run.jobId && isRunning && <JobPanel jobId={run.jobId} onDone={() => void reload()} />}
      {trials.length > 0 && (
        <table>
          <thead>
            <tr><th>Case</th><th>Loại</th><th>Prompt</th><th>Trạng thái</th><th>Trigger</th><th>Success</th><th>Process</th><th>Thời gian</th><th>Chi phí</th></tr>
          </thead>
          <tbody>
            {trials.map((t) => (
              <tr key={t.trialId}>
                <td>{t.suite}{t.repeat > 0 && <span className="muted"> #{t.repeat + 1}</span>}</td>
                <td>{CATEGORY_LABEL[t.category]}</td>
                <td title={t.prompt}>{t.prompt.length > 70 ? `${t.prompt.slice(0, 70)}…` : t.prompt}</td>
                <td><TrialStatus t={t} /></td>
                <td><TriggerCell t={t} /></td>
                <td><SuccessCell t={t} /></td>
                <td><ProcessCell t={t} /></td>
                <td>{secs(t.durationMs)}</td>
                <td>{usd(t.usage.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
