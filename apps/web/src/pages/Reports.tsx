import { useEffect, useState } from 'react'
import { Link, Route, Routes, useNavigate, useParams } from 'react-router'
import { api } from '../api.ts'
import { statusBadge } from '../components/JobPanel.tsx'
import { ProcessCell, RunProgress, RunScoreBadge, SuccessCell, TrialStatus, TriggerCell, notApplicable, type RunDetail } from '../components/RunProgress.tsx'
import { EvalRecordsTable } from '../components/EvalRecordsTable.tsx'
import { ResultGrid } from '../components/ResultGrid.tsx'
import { RunCompare } from '../components/RunCompare.tsx'
import { BreakdownTable, ScoreBoard, TrendChart, categoryLabel, type TrendPoint } from '../components/Scores.tsx'
import { SummaryView, type SummaryPayload } from '../components/SummaryView.tsx'
import { CATEGORY_LABEL, EXPECT_LABEL } from '../categories.ts'
import { pct, secs, tokens, usd, when } from '../format.ts'
import { useApi } from '../hooks/useApi.ts'
import type { BreakdownRow, RunReport, RunTotals, Scores, TrialResult } from '../types.ts'

interface ReportListItem {
  skill: string
  uploaded: boolean
  runs: number
  latest: { id: string; createdAt: string; scores: Scores | null; totals: RunTotals | null } | null
  costUsd: number
}

interface SkillReport {
  summary: {
    skill: string
    runs: number
    latest: RunReport | null
    pooled: { scores: Scores; byCategory: Record<string, BreakdownRow>; bySuite: Record<string, BreakdownRow>; totals: RunTotals } | null
    trend: TrendPoint[]
    totals: RunTotals
  }
  runs: RunReport[]
  runsTotal: number
}

function Totals({ t }: { t: RunTotals | null }) {
  if (!t) return null
  return (
    <div className="row muted">
      <span>{t.trials} trial</span>
      <span>{t.errors} lỗi/timeout</span>
      <span>{tokens(t.tokens)} token</span>
      <span>{usd(t.costUsd)}</span>
      <span>{secs(t.durationMs)} tổng thời gian trial</span>
    </div>
  )
}

function ReportList() {
  const { data, error } = useApi<ReportListItem[]>('/api/reports')
  const navigate = useNavigate()
  if (error) return <div className="error">{error}</div>
  return (
    <section>
      <h1>Reports</h1>
      <div className="panel">
        {!data ? (
          <span className="spinner" />
        ) : data.length === 0 ? (
          <p className="muted">Chưa có skill nào.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Skill</th><th>Điểm gần nhất</th><th>Success rate</th><th>Trigger rate</th><th>False positive</th><th>Run</th><th>Chi phí</th><th>Lần cuối</th></tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.skill} className="clickable" onClick={() => navigate(`/reports/${r.skill}`)}>
                  <td><Link to={`/reports/${r.skill}`}>{r.skill}</Link>{!r.uploaded && <span className="badge warn"> đã xóa</span>}</td>
                  <td>{r.latest ? <RunScoreBadge run={{ status: 'succeeded', scores: r.latest.scores, totals: r.latest.totals }} /> : '—'}</td>
                  <td>{pct(r.latest?.scores?.successRate)}</td>
                  <td>{pct(r.latest?.scores?.triggerRate)}</td>
                  <td>{pct(r.latest?.scores?.falsePositiveRate)}</td>
                  <td>{r.runs}</td>
                  <td>{usd(r.costUsd)}</td>
                  <td>{r.latest ? when(r.latest.createdAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

function SkillReportPage() {
  const { skill = '' } = useParams()
  const navigate = useNavigate()
  const { data, error } = useApi<SkillReport>(`/api/reports/${skill}`)
  if (error) return <div className="error">{error}</div>
  if (!data) return <span className="spinner" />
  const { summary, runs, runsTotal } = data
  return (
    <section>
      <div className="row">
        <h1 className="grow"><Link to="/reports">Reports</Link> / <Link to={`/reports/${skill}`}>{skill}</Link> / số liệu</h1>
        <Link to={`/reports/${skill}`}>Tổng hợp (summary)</Link>
        <Link to={`/test?skill=${skill}`}>Chạy test</Link>
      </div>
      <div className="panel">
        <ScoreBoard title={summary.latest ? `Run gần nhất · ${when(summary.latest.createdAt)}` : 'Run gần nhất'} scores={summary.latest?.scores ?? null} />
        {summary.latest && <Totals t={summary.latest.totals} />}
      </div>
      <div className="panel">
        <ScoreBoard title={`Gộp toàn bộ ${summary.trend.length} run đã xong`} scores={summary.pooled?.scores ?? null} />
        <Totals t={summary.totals} />
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Xu hướng điểm tổng</h2>
        <TrendChart points={summary.trend} onSelect={(id) => navigate(`/reports/${skill}/runs/${id}`)} />
      </div>
      {summary.pooled && (
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Theo loại prompt (gộp)</h2>
          <BreakdownTable rows={summary.pooled.byCategory} label={categoryLabel} keyLabel="Loại" />
          <h2>Theo case (gộp)</h2>
          <BreakdownTable rows={summary.pooled.bySuite} label={(k) => k} keyLabel="Case" />
        </div>
      )}
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>So sánh hai run</h2>
        <RunCompare skill={skill} runs={runs} />
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Các run{runsTotal > runs.length && <span className="muted"> (hiển thị {runs.length}/{runsTotal} gần nhất; tổng hợp ở trên tính trên toàn bộ)</span>}</h2>
        <table>
          <thead>
            <tr><th>Thời gian</th><th>Trạng thái</th><th>Điểm</th><th>Success</th><th>Trigger</th><th>Case</th><th>Trial</th><th>Model</th><th>Skill hash</th><th>Chi phí</th></tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => navigate(`/reports/${skill}/runs/${r.id}`)}>
                <td>{when(r.createdAt)}</td>
                <td>{statusBadge(r.status)}</td>
                <td><RunScoreBadge run={r} /></td>
                <td>{pct(r.scores?.successRate)}</td>
                <td>{pct(r.scores?.triggerRate)}</td>
                <td>{r.config.suites.length}</td>
                <td>{r.totals?.trials ?? '—'}</td>
                <td>{r.env?.model ?? '—'}</td>
                <td><code>{r.env?.skillHash ?? '—'}</code></td>
                <td>{usd(r.totals?.costUsd ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Trang đích của một skill: summary do agent viết. Số liệu chi tiết nằm ở `/details` và trang run. */
function SummaryPage() {
  const { skill = '' } = useParams()
  const [live, setLive] = useState(false)
  const { data, error, reload } = useApi<SummaryPayload>(`/api/reports/${skill}/summary`, live ? 3000 : undefined)
  const working = data?.summary?.status === 'running' || data?.summary?.status === 'queued'
  useEffect(() => setLive(!!working), [working])
  if (error) return <div className="error">{error}</div>
  if (!data) return <span className="spinner" />
  return <SummaryView skill={skill} data={data} onChanged={() => void reload()} />
}

function RunReportPage() {
  const { skill = '', runId = '' } = useParams()
  const navigate = useNavigate()
  const [live, setLive] = useState(false)
  const [rerunError, setRerunError] = useState<string | null>(null)
  // Tự làm mới khi run đang chạy (kể cả sau khi bấm chạy lại trial lỗi) để trang tự chuyển về report khi xong.
  const { data, error, reload } = useApi<RunDetail>(`/api/runs/${runId}`, live ? 2500 : undefined)
  const active = data?.run.status === 'running' || data?.run.status === 'queued'
  useEffect(() => setLive(active), [active])
  // API run/trial dùng route chung `/api/runs/…`; URL giao diện theo skill nên phải khớp skill của run.
  const owner = data?.run.skill
  useEffect(() => {
    if (owner && owner !== skill) navigate(`/reports/${owner}/runs/${runId}`, { replace: true })
  }, [owner, skill, runId, navigate])
  if (error) return <div className="error">{error}</div>
  if (!data || owner !== skill) return <span className="spinner" />
  const { run, trials, promptSets, matrix = {} } = data
  if (run.status === 'running' || run.status === 'queued') return <RunProgress runId={runId} />
  const errorTrials = trials.filter((t) => t.status === 'error').length
  const rerun = () => {
    setRerunError(null)
    api(`/api/runs/${runId}/rerun-errors`, { method: 'POST' }).then(() => reload(), (e: Error) => setRerunError(e.message))
  }
  return (
    <section>
      <div className="row">
        <h1 className="grow"><Link to="/reports">Reports</Link> / <Link to={`/reports/${skill}`}>{skill}</Link> / run</h1>
        <Link to={`/reports/${skill}`}>Tổng hợp (summary)</Link>
        {errorTrials > 0 && <button onClick={rerun} title="Chạy lại riêng các trial lỗi hạ tầng, giữ nguyên bộ prompt và giới hạn tốc độ">Chạy lại {errorTrials} trial lỗi</button>}
        <a href={`/api/reports/runs/${runId}/trials.csv`}>CSV</a>
        <a href={`/api/runs/${runId}`} download={`run-${runId}.json`}>JSON</a>
        <button className="danger" onClick={() => confirm('Xóa run này khỏi report?') && void api(`/api/runs/${runId}`, { method: 'DELETE' }).then(() => navigate(`/reports/${skill}`))}>Xóa</button>
      </div>
      <div className="panel stack">
        <div className="row">
          {statusBadge(run.status)}
          <span>{when(run.createdAt)}</span>
          <span className="muted">Pi {run.env?.piVersion ?? '?'} · {run.env?.model ?? '?'} · image <code>{run.env?.imageTag ?? '?'}</code> · skill <code>{run.env?.skillHash ?? '?'}</code> · pi-ext <code>{run.env?.piExtCommit?.slice(0, 10) ?? '?'}</code> · bước process: {run.env?.stepsSource ?? 'không có'}</span>
        </div>
        <div className="muted">
          Sinh prompt: {run.config.generator} · lặp {run.config.repeats} · song song {run.config.concurrency ?? '?'} · loại:{' '}
          {Object.entries(run.config.categories).filter(([, n]) => n).map(([c, n]) => `${categoryLabel(c)}×${n}`).join(', ')}
        </div>
        {run.error && <div className="error">{run.error}</div>}
        {rerunError && <div className="error">{rerunError}</div>}
        <ScoreBoard scores={run.scores} />
        <Totals t={run.totals} />
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Bản ghi đánh giá (Pi và Claude eval)</h2>
        <EvalRecordsTable runId={runId} cases={run.config.suites.length} />
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Theo loại prompt</h2>
        <BreakdownTable rows={run.byCategory as Record<string, BreakdownRow>} label={categoryLabel} keyLabel="Loại" />
        <h2>Theo case</h2>
        <BreakdownTable rows={run.bySuite} label={(k) => k} keyLabel="Case" />
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Kết quả: case × loại prompt</h2>
        <ResultGrid skill={skill} trials={trials} matrix={matrix} />
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Bộ prompt đã sinh</h2>
        {promptSets.map((s) => (
          <div key={s.suite} className="stack" style={{ marginBottom: 12 }}>
            <strong>{s.suite} <span className="muted">({s.generator})</span></strong>
            {s.warnings.map((w) => <div key={w} className="notice">{w}</div>)}
            <table>
              <tbody>
                {s.prompts.map((p) => (
                  <tr key={p.id}><td style={{ width: 140 }}>{CATEGORY_LABEL[p.category]}</td><td>{p.text}</td><td style={{ width: 120 }}>{EXPECT_LABEL[p.expectTrigger]}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </section>
  )
}

function TrialReportPage() {
  const { skill = '', runId = '', trialId = '' } = useParams()
  const navigate = useNavigate()
  const { data: t, error } = useApi<TrialResult & { skill: string | null }>(`/api/runs/${runId}/trials/${encodeURIComponent(trialId)}`)
  useEffect(() => {
    if (t?.skill && t.skill !== skill) navigate(`/reports/${t.skill}/runs/${runId}/trials/${encodeURIComponent(trialId)}`, { replace: true })
  }, [t, skill, runId, trialId, navigate])
  if (error) return <div className="error">{error}</div>
  if (!t || (t.skill && t.skill !== skill)) return <span className="spinner" />
  const log = (file: string) => `/api/runs/${runId}/trials/${encodeURIComponent(trialId)}/log?file=${file}`
  return (
    <section>
      <h1><Link to="/reports">Reports</Link> / <Link to={`/reports/${skill}`}>{skill}</Link> / <Link to={`/reports/${skill}/runs/${runId}`}>run</Link> / trial</h1>
      <div className="panel stack">
        <div className="row">
          <TrialStatus t={t} />
          <strong>{t.suite}</strong>
          <span className="badge">{CATEGORY_LABEL[t.category]}</span>
          <span className="muted">lần {t.repeat + 1} · {t.model ?? '?'}</span>
          <span className="grow" />
          <a href={log('events')} target="_blank" rel="noreferrer">events.jsonl</a>
          <a href={log('stderr')} target="_blank" rel="noreferrer">stderr</a>
          <a href={log('changes')} target="_blank" rel="noreferrer">thay đổi workspace</a>
        </div>
        <pre>{t.prompt}</pre>
        {t.error && <div className="error">{t.error}</div>}
        {t.parseWarnings.map((w) => <div key={w} className="notice">{w}</div>)}
      </div>
      <div className="grid" style={{ marginBottom: 16 }}>
        <div className="stat">
          <div className="l">Trigger · kỳ vọng {EXPECT_LABEL[t.expectTrigger]}</div>
          <div className="v"><TriggerCell t={t} /></div>
          <div className="l">{t.triggerEvidence ? `đọc SKILL.md ở tool call #${t.triggerEvidence.index + 1}${t.skillUsed ? ', có dùng tiếp' : ', không dùng tiếp'}` : 'không có tool call đọc SKILL.md'}</div>
        </div>
        <div className="stat"><div className="l">Success</div><div className="v"><SuccessCell t={t} /></div></div>
        <div className="stat"><div className="l">Process</div><div className="v">{notApplicable(t) ? '—' : t.process ? `${Math.round(t.process.score * 100)}%` : 'N/A'}</div></div>
        <div className="stat"><div className="l">Hiệu quả</div><div className="v">{t.efficiency === null ? 'N/A' : `${Math.round(t.efficiency * 100)}%`}</div></div>
        <div className="stat"><div className="l">Token · chi phí</div><div className="v">{tokens(t.usage.totalTokens)}</div><div className="l">{usd(t.usage.costUsd)} · in {tokens(t.usage.input)} / out {tokens(t.usage.output)}</div></div>
        <div className="stat"><div className="l">Thời gian · lượt</div><div className="v">{secs(t.durationMs)}</div><div className="l">{t.turns} lượt · {t.toolCalls} tool ({t.toolErrors} lỗi) · {t.retries} retry</div></div>
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Check thành công{notApplicable(t) && <span className="muted"> (chỉ để tham khảo: loại prompt này chỉ chấm trigger)</span>}</h2>
        <table>
          <tbody>
            {t.successChecks.map((c, i) => (
              <tr key={i}>
                <td>{c.ok === null ? <span className="muted">N/A</span> : <span className={`badge ${c.ok ? 'ok' : 'bad'}`}>{c.ok ? 'đạt' : 'trượt'}</span>}</td>
                <td>{c.name}{c.optional && <span className="muted"> (tùy chọn)</span>}</td>
                <td><pre style={{ margin: 0, maxHeight: 120 }}>{c.detail}</pre></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {t.process && !notApplicable(t) && (
        <div className="panel row">
          <strong>Bước process:</strong>
          {t.process.matched.map((s) => <span key={s} className="badge ok">✓ {s}</span>)}
          {t.process.missing.map((s) => <span key={s} className="badge bad">✗ {s}</span>)}
          {t.process.forbiddenHits.map((s) => <span key={s} className="badge bad">cấm: {s}</span>)}
        </div>
      )}
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Chuỗi tool call</h2>
        <table>
          <tbody>
            {t.steps.map((s) => (
              <tr key={s.index} style={t.triggerEvidence?.index === s.index ? { background: 'var(--accent-soft)' } : undefined}>
                <td>{s.index + 1}</td>
                <td><code>{s.tool}</code>{s.isError && <span className="badge bad"> lỗi</span>}</td>
                <td><code>{s.argsSummary}</code></td>
                <td>{s.durationMs !== undefined ? secs(s.durationMs) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Câu trả lời cuối</h2>
        <pre>{t.finalText || '(trống)'}</pre>
      </div>
    </section>
  )
}

export function ReportsPage() {
  return (
    <Routes>
      <Route index element={<ReportList />} />
      <Route path=":skill" element={<SummaryPage />} />
      <Route path=":skill/details" element={<SkillReportPage />} />
      <Route path=":skill/runs/:runId" element={<RunReportPage />} />
      <Route path=":skill/runs/:runId/trials/:trialId" element={<TrialReportPage />} />
    </Routes>
  )
}
