import { Link } from 'react-router'
import { api } from '../api.ts'
import { CATEGORY_LABEL, EXPECT_LABEL } from '../categories.ts'
import { gradeClass, secs, usd } from '../format.ts'
import { useEffect, useState } from 'react'
import { useApi } from '../hooks/useApi.ts'
import { INSUFFICIENT_LABEL, OUTCOME_LABEL, insufficientData, trialOutcome } from '../reportLogic.ts'
import type { BreakdownRow, Job, PromptCategory, PromptSet, RunReport, TrialResult } from '../types.ts'
import { JobPanel, statusBadge } from './JobPanel.tsx'

export interface RunDetail {
  run: RunReport
  promptSets: PromptSet[]
  trials: TrialResult[]
  /** Ô case × loại prompt (điểm phân rã theo logic của Evaluator). */
  matrix?: Record<string, Partial<Record<PromptCategory, BreakdownRow>>>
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
  // Trial `error` là lỗi hạ tầng (provider, proxy, môi trường), không phải kết quả của skill.
  if (t.status === 'error') return <span className="badge warn" title={t.error ?? 'Lỗi hạ tầng'}>lỗi hạ tầng</span>
  return <span className={`badge ${t.status === 'ok' ? 'ok' : t.status === 'cancelled' ? 'warn' : 'bad'}`}>{t.status}</span>
}

/** Kết quả đạt / trượt / lỗi hạ tầng / đã hủy của một trial. */
export function OutcomeBadge({ t }: { t: TrialResult }) {
  const o = trialOutcome(t)
  return <span className={`badge ${o === 'ok' ? 'ok' : o === 'fail' ? 'bad' : o === 'infra' ? 'warn' : ''}`} title={t.error}>{OUTCOME_LABEL[o]}</span>
}

/** Điểm tổng của run; run toàn lỗi hạ tầng hiện "không đủ dữ liệu" thay vì hạng F. */
export function RunScoreBadge({ run }: { run: Pick<RunReport, 'status' | 'scores' | 'totals'> }) {
  if (run.scores?.overall != null) return <span className={`badge ${gradeClass(run.scores.grade)}`}>{run.scores.overall} · {run.scores.grade}</span>
  if (insufficientData(run)) return <span className="badge warn" title="Mọi trial gặp lỗi hạ tầng nên chưa có điểm">{INSUFFICIENT_LABEL}</span>
  return <>—</>
}

/** Mức giới hạn tốc độ của run và trạng thái chờ hiện tại (nghỉ giữa test hoặc thử lại lỗi tạm thời), đếm ngược từng giây. */
function RateLimitStatus({ jobId, rateLimitSec, active }: { jobId?: string; rateLimitSec?: number; active: boolean }) {
  const job = useApi<Job>(active && jobId ? `/api/jobs/${jobId}` : null, 1000)
  const wait = job.data?.progress?.wait
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!wait) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [wait?.until])
  const left = wait ? Math.max(0, Math.ceil((Date.parse(wait.until) - now) / 1000)) : 0
  const retrying = !!wait && wait.reason.startsWith('Lỗi tạm thời')
  return (
    <div className="row">
      <span className="badge">Giới hạn tốc độ: nghỉ {rateLimitSec ?? 10}s sau mỗi test</span>
      {active && wait && left > 0 && (
        <span className={`badge ${retrying ? 'warn' : ''}`}>
          {retrying ? `${wait.reason} (502/503/429, chưa tính là lỗi)` : 'Đang nghỉ'} · còn {left}s
        </span>
      )}
    </div>
  )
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
        {!isRunning && <RunScoreBadge run={run} />}
        <span className="grow" />
        <Link to={`/reports/${run.skill}/runs/${run.id}`}>Report</Link>
        {isRunning && <button className="danger" onClick={() => void api(`/api/runs/${run.id}/cancel`, { method: 'POST' }).then(reload)}>Hủy</button>}
      </div>
      {run.error && <div className="error">{run.error}</div>}
      <RateLimitStatus {...(run.jobId ? { jobId: run.jobId } : {})} {...(run.config.rateLimitSec ? { rateLimitSec: run.config.rateLimitSec } : {})} active={isRunning} />
      {run.jobId && isRunning && <JobPanel jobId={run.jobId} onDone={() => void reload()} />}
      {promptSets.length > 0 && (
        <details open={trials.length === 0}>
          <summary>Bộ prompt đã lưu ({planned / Math.max(1, run.config.repeats)} prompt{run.config.reusePromptsFrom ? ', dùng lại từ run trước' : ''})</summary>
          {promptSets.map((s) => (
            <div key={s.suite} className="stack" style={{ margin: '8px 0' }}>
              <strong>{s.suite} <span className="muted">({s.generator})</span></strong>
              {s.warnings.map((w) => <div key={w} className="notice">{w}</div>)}
              <table>
                <tbody>
                  {s.prompts.map((p) => (
                    <tr key={p.id}>
                      <td style={{ width: 140 }}>{CATEGORY_LABEL[p.category]}</td>
                      <td style={{ whiteSpace: 'pre-wrap' }}>{p.text}</td>
                      <td style={{ width: 120 }}>{EXPECT_LABEL[p.expectTrigger]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </details>
      )}
      {trials.length > 0 && (
        <table>
          <thead>
            <tr><th>Case</th><th>Loại</th><th>Prompt</th><th>Trạng thái</th><th>Trigger</th><th>Success</th><th>Process</th><th>Thời gian</th><th>Chi phí</th><th>Log</th></tr>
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
                <td>
                  <a href={`/api/runs/${run.id}/trials/${encodeURIComponent(t.trialId)}/log?file=events`} target="_blank" rel="noreferrer">events</a>{' '}
                  <a href={`/api/runs/${run.id}/trials/${encodeURIComponent(t.trialId)}/log?file=stderr`} target="_blank" rel="noreferrer">stderr</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
