import { Link, Route, Routes, useNavigate, useParams } from 'react-router'
import { api } from '../api.ts'
import { statusBadge } from '../components/JobPanel.tsx'
import { ProcessCell, RunProgress, SuccessCell, TrialStatus, TriggerCell, notApplicable, type RunDetail } from '../components/RunProgress.tsx'
import { BreakdownTable, ScoreBoard, TrendChart, categoryLabel, type TrendPoint } from '../components/Scores.tsx'
import { CATEGORY_LABEL, EXPECT_LABEL } from '../categories.ts'
import { gradeClass, pct, secs, tokens, usd, when } from '../format.ts'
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
                  <td>{r.latest?.scores?.overall != null ? <span className={`badge ${gradeClass(r.latest.scores.grade)}`}>{r.latest.scores.overall} · {r.latest.scores.grade}</span> : '—'}</td>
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
  const { summary, runs } = data
  return (
    <section>
      <div className="row">
        <h1 className="grow"><Link to="/reports">Reports</Link> / {skill}</h1>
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
        <h2 style={{ marginTop: 0 }}>Các run</h2>
        <table>
          <thead>
            <tr><th>Thời gian</th><th>Trạng thái</th><th>Điểm</th><th>Success</th><th>Trigger</th><th>Case</th><th>Trial</th><th>Model</th><th>Skill hash</th><th>Chi phí</th></tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className="clickable" onClick={() => navigate(`/reports/${skill}/runs/${r.id}`)}>
                <td>{when(r.createdAt)}</td>
                <td>{statusBadge(r.status)}</td>
                <td>{r.scores?.overall != null ? <span className={`badge ${gradeClass(r.scores.grade)}`}>{r.scores.overall} · {r.scores.grade}</span> : '—'}</td>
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

function RunReportPage() {
  const { skill = '', runId = '' } = useParams()
  const navigate = useNavigate()
  const { data, error } = useApi<RunDetail>(`/api/runs/${runId}`)
  if (error) return <div className="error">{error}</div>
  if (!data) return <span className="spinner" />
  const { run, trials, promptSets } = data
  if (run.status === 'running' || run.status === 'queued') return <RunProgress runId={runId} />
  return (
    <section>
      <div className="row">
        <h1 className="grow"><Link to="/reports">Reports</Link> / <Link to={`/reports/${skill}`}>{skill}</Link> / run</h1>
        <a href={`/api/reports/runs/${runId}/trials.csv`}>CSV</a>
        <a href={`/api/runs/${runId}`} download={`run-${runId}.json`}>JSON</a>
        <button className="danger" onClick={() => confirm('Xóa run này khỏi report?') && void api(`/api/runs/${runId}`, { method: 'DELETE' }).then(() => navigate(`/reports/${skill}`))}>Xóa</button>
      </div>
      <div className="panel stack">
        <div className="row">
          {statusBadge(run.status)}
          <span>{when(run.createdAt)}</span>
          <span className="muted">Pi {run.env?.piVersion ?? '?'} · {run.env?.model ?? '?'} · image <code>{run.env?.imageTag ?? '?'}</code> · skill <code>{run.env?.skillHash ?? '?'}</code> · bước process: {run.env?.stepsSource ?? 'không có'}</span>
        </div>
        <div className="muted">
          Sinh prompt: {run.config.generator} · lặp {run.config.repeats} · song song {run.config.concurrency ?? '?'} · loại:{' '}
          {Object.entries(run.config.categories).filter(([, n]) => n).map(([c, n]) => `${categoryLabel(c)}×${n}`).join(', ')}
        </div>
        {run.error && <div className="error">{run.error}</div>}
        <ScoreBoard scores={run.scores} />
        <Totals t={run.totals} />
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Theo loại prompt</h2>
        <BreakdownTable rows={run.byCategory as Record<string, BreakdownRow>} label={categoryLabel} keyLabel="Loại" />
        <h2>Theo case</h2>
        <BreakdownTable rows={run.bySuite} label={(k) => k} keyLabel="Case" />
      </div>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Trial</h2>
        <table>
          <thead>
            <tr><th>Case</th><th>Loại</th><th>Prompt</th><th>Trạng thái</th><th>Trigger (kỳ vọng)</th><th>Success</th><th>Process</th><th>Tool</th><th>Thời gian</th><th>Chi phí</th></tr>
          </thead>
          <tbody>
            {trials.map((t) => (
              <tr key={t.trialId} className="clickable" onClick={() => navigate(`/reports/${skill}/runs/${runId}/trials/${encodeURIComponent(t.trialId)}`)}>
                <td>{t.suite}{t.repeat > 0 && <span className="muted"> #{t.repeat + 1}</span>}</td>
                <td>{CATEGORY_LABEL[t.category]}</td>
                <td title={t.prompt}>{t.prompt.length > 60 ? `${t.prompt.slice(0, 60)}…` : t.prompt}</td>
                <td><TrialStatus t={t} /></td>
                <td><TriggerCell t={t} /> <span className="muted">{EXPECT_LABEL[t.expectTrigger]}</span></td>
                <td><SuccessCell t={t} /></td>
                <td><ProcessCell t={t} /></td>
                <td>{t.toolCalls}</td>
                <td>{secs(t.durationMs)}</td>
                <td>{usd(t.usage.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
  const { data: t, error } = useApi<TrialResult>(`/api/runs/${runId}/trials/${encodeURIComponent(trialId)}`)
  if (error) return <div className="error">{error}</div>
  if (!t) return <span className="spinner" />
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
      <Route path=":skill" element={<SkillReportPage />} />
      <Route path=":skill/runs/:runId" element={<RunReportPage />} />
      <Route path=":skill/runs/:runId/trials/:trialId" element={<TrialReportPage />} />
    </Routes>
  )
}
