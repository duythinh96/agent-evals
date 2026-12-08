import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api.ts'
import { gradeClass, when } from '../format.ts'
import { VERDICT_INFO, summaryToMarkdown } from '../summaryLogic.ts'
import type { RunReport, SkillSummaryPayload, SkillSummaryRecord } from '../types.ts'
import { JobPanel } from './JobPanel.tsx'

export interface SummaryPayload {
  run: RunReport | null
  summary: SkillSummaryRecord | null
}

type Finding = SkillSummaryPayload['strengths'][number]

function Findings({ title, items }: { title: string; items: Finding[] }) {
  return (
    <>
      <h2>{title}</h2>
      {items.length === 0 ? (
        <p className="muted">Không có.</p>
      ) : (
        <ul className="findings">
          {items.map((f, i) => (
            <li key={i}>
              {f.text}
              {f.evidence.length > 0 && <div className="muted evidence">Dẫn chứng: {f.evidence.join(' · ')}</div>}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  return (
    <button className="link" onClick={() => void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) })} title="Sao chép đoạn gợi ý">
      {done ? 'đã chép' : 'sao chép'}
    </button>
  )
}

function LowScore({ items }: { items: SkillSummaryPayload['lowScoreAnalysis'] }) {
  if (items.length === 0) return null
  return (
    <>
      <h2>Điểm thấp: nguyên nhân và cách sửa</h2>
      {items.map((it, i) => (
        <div key={i} className="lowscore">
          <h3>{it.criterion} <span className="muted">· độ tin cậy {it.confidence === 'high' ? 'cao' : it.confidence === 'low' ? 'thấp' : 'vừa'}</span></h3>
          <p>{it.cause}</p>
          {it.evidence.length > 0 && <div className="muted evidence">Dẫn chứng: {it.evidence.join(' · ')}</div>}
          {it.skillMdQuote && (
            <>
              <div className="muted">Câu cần xem lại trong SKILL.md</div>
              <blockquote className="quote">{it.skillMdQuote}</blockquote>
            </>
          )}
          {it.suggestedRewrite && (
            <>
              <div className="muted">Gợi ý viết lại · <CopyButton text={it.suggestedRewrite} /></div>
              <blockquote className="quote suggest">{it.suggestedRewrite}</blockquote>
            </>
          )}
        </div>
      ))}
    </>
  )
}

const download = (name: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** Trang tổng hợp: chỉ hiện summary do agent viết; không hiện bảng số liệu. */
export function SummaryView({ skill, data, onChanged }: { skill: string; data: SummaryPayload; onChanged: () => void }) {
  const { run, summary: rec } = data
  const [cli, setCli] = useState<'claude' | 'codex'>('claude')
  const [jobId, setJobId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const regenerate = () => {
    setError(null)
    api<{ job: { id: string } }>(`/api/reports/${skill}/summary`, { method: 'POST', json: { ...(run ? { runId: run.id } : {}), cli } }).then(
      (r) => setJobId(r.job.id),
      (e: Error) => setError(e.message),
    )
  }
  const working = rec?.status === 'running' || rec?.status === 'queued'
  const s = rec?.summary ?? null
  const score = run?.scores?.overall != null ? `${run.scores.overall} · ${run.scores.grade}` : null
  const markdown = s && rec ? summaryToMarkdown({ skill, summary: s, score, runDate: run ? when(run.createdAt) : null, model: run?.env?.model ?? null, warnings: rec.warnings }) : ''

  return (
    <section>
      <div className="row">
        <h1 className="grow"><Link to="/reports">Reports</Link> / {skill}</h1>
        {run && <Link to={`/reports/${skill}/runs/${run.id}`}>Xem số liệu của run</Link>}
        <Link to={`/reports/${skill}/details`}>Số liệu cả skill</Link>
        <Link to={`/test?skill=${skill}`}>Chạy test</Link>
      </div>

      {!run && <div className="panel"><p className="muted">Skill này chưa có run nào đã xong. <Link to={`/test?skill=${skill}`}>Chạy test</Link> để có summary.</p></div>}

      {jobId && (
        <div className="panel">
          <JobPanel jobId={jobId} onDone={() => { setJobId(null); onChanged() }} />
        </div>
      )}
      {error && <div className="error">{error}</div>}
      {working && !jobId && <div className="panel"><span className="spinner" /> Đang viết summary… trang tự cập nhật khi xong.</div>}

      {run && !rec && !jobId && (
        <div className="panel stack">
          <p className="muted">Run {when(run.createdAt)} chưa có summary.</p>
          <div className="row"><button className="primary" onClick={regenerate}>Tạo summary</button></div>
        </div>
      )}

      {rec?.status === 'failed' && (
        <div className="panel stack">
          <div className="error">Không tạo được summary: {rec.error}</div>
          <div className="row"><button className="primary" onClick={regenerate}>Thử lại</button></div>
        </div>
      )}

      {s && rec && (
        <article className="panel md">
          <div className="row">
            <span className={`badge verdict ${VERDICT_INFO[s.verdict].cls}`} title={VERDICT_INFO[s.verdict].hint}>{VERDICT_INFO[s.verdict].label}</span>
            {score && <span className={`badge ${gradeClass(run?.scores?.grade)}`} title="Điểm tổng của run này">{score}</span>}
            <span className="muted grow">{run ? `Run ${when(run.createdAt)}${run.env?.model ? ` · ${run.env.model}` : ''}` : ''}</span>
            <button onClick={() => download(`summary-${skill}.md`, markdown)}>Tải .md</button>
          </div>
          <p className="headline">{s.headline}</p>
          <p>{s.scoreExplanation}</p>
          <Findings title="Điểm mạnh" items={s.strengths} />
          <Findings title="Điểm yếu" items={s.weaknesses} />
          <Findings title="Thiếu sót" items={s.gaps} />
          <LowScore items={s.lowScoreAnalysis} />
          {(s.sourceNotes.length > 0 || rec.warnings.length > 0) && (
            <>
              <h2>Ghi chú về dữ liệu</h2>
              <ul className="findings muted">
                {[...s.sourceNotes, ...rec.warnings].map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            </>
          )}
          <div className="row md-foot">
            <span className="muted grow">Viết bởi {rec.generator ?? 'không cần agent'} · {when(rec.createdAt)}</span>
            {run && (
              <>
                <select value={cli} onChange={(e) => setCli(e.target.value as typeof cli)}>
                  <option value="claude">Claude Code</option>
                  <option value="codex">Codex</option>
                </select>
                <button onClick={regenerate} disabled={!!jobId || working}>Tạo lại</button>
              </>
            )}
          </div>
        </article>
      )}
    </section>
  )
}
