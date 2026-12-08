import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api.ts'
import { CATEGORIES, CATEGORY_LABEL, EXPECT_LABEL, PI_THINKING_LEVELS, RATE_LIMIT_HINT, RATE_LIMIT_LEVELS } from '../categories.ts'
import { promptsForCase } from '../promptPlan.ts'
import { INSUFFICIENT_LABEL, insufficientData } from '../reportLogic.ts'
import { claudeEvalExecutions } from '../summaryLogic.ts'
import { statusBadge } from '../components/JobPanel.tsx'
import { RunProgress } from '../components/RunProgress.tsx'
import { gradeClass, when } from '../format.ts'
import { useApi } from '../hooks/useApi.ts'
import type { PromptCategory, RunReport, RunnerConfig } from '../types.ts'
import type { SkillSummary } from './Skills.tsx'

interface SuiteSummary {
  id: string
  skill: string | null
  title: string | null
  prompt: string | null
  valid: boolean
  allowedCategories: PromptCategory[] | null
}

const DEFAULT_COUNTS: Partial<Record<PromptCategory, number>> = { canonical: 1, paraphrase: 1, near_miss: 1, irrelevant: 1 }

export function TestPage() {
  const [params, setParams] = useSearchParams()
  const skill = params.get('skill') ?? ''
  const skills = useApi<SkillSummary[]>('/api/skills')
  const suites = useApi<SuiteSummary[]>(`/api/suites${skill ? `?skill=${skill}` : ''}`)
  const recent = useApi<RunReport[]>('/api/runs?limit=10', 5000)
  // Run đang hoạt động lấy riêng, không phụ thuộc 10 run gần nhất: batch nhiều skill không mất panel khi tải lại.
  const active = useApi<RunReport[]>('/api/runs?active=1', 5000)
  const [reuse, setReuse] = useState('')
  const reuseDetail = useApi<{ promptSets: { suite: string; prompts: unknown[] }[] }>(reuse ? `/api/runs/${reuse}` : null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [counts, setCounts] = useState(DEFAULT_COUNTS)
  const [repeats, setRepeats] = useState(1)
  const [generator, setGenerator] = useState<'claude' | 'codex' | 'seed'>('claude')
  const [concurrency, setConcurrency] = useState('')
  const [rateSec, setRateSec] = useState('')
  const [thinking, setThinking] = useState('')
  const settings = useApi<{ runner: RunnerConfig }>('/api/settings')
  const defaultRate = settings.data?.runner.rateLimitSec ?? 10
  const [model, setModel] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [started, setStarted] = useState<string[]>([])
  const system = useApi<{ claudeEval?: boolean }>('/api/system')
  const claudeEvalSupported = system.data?.claudeEval === true
  // Claude eval mặc định tắt vì chạy model thật nên tốn tiền; summary mặc định bật.
  const [claudeEval, setClaudeEval] = useState(false)
  const [ceRuns, setCeRuns] = useState(1)
  const [ceMaxCost, setCeMaxCost] = useState(1)
  const [summaryCli, setSummaryCli] = useState<'claude' | 'codex' | 'off'>('claude')

  useEffect(() => setSelected(new Set()), [skill])

  const valid = suites.data?.filter((s) => s.valid) ?? []
  const promptsOf = (s: SuiteSummary) =>
    reuse ? (reuseDetail.data?.promptSets.find((p) => p.suite === s.id)?.prompts.length ?? 0) : promptsForCase(counts, s.allowedCategories, generator)
  const chosen = valid.filter((s) => selected.has(s.id))
  const emptyCases = chosen.filter((s) => promptsOf(s) === 0)
  const totalTrials = chosen.reduce((a, s) => a + promptsOf(s), 0) * repeats
  const reusable = (recent.data ?? []).filter((r) => r.status !== 'queued' && (!skill || r.skill === skill))
  const running = useMemo(() => active.data?.map((r) => r.id) ?? [], [active.data])
  const watching = [...new Set([...started, ...running])]

  function toggle(id: string) {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  async function run() {
    setError(null)
    setBusy(true)
    try {
      const res = await api<{ runs: RunReport[] }>('/api/runs', {
        method: 'POST',
        json: {
          suites: [...selected],
          categories: counts,
          repeats,
          generator,
          ...(reuse ? { reusePromptsFrom: reuse } : {}),
          ...(concurrency ? { concurrency: Number(concurrency) } : {}),
          ...(rateSec ? { rateLimitSec: Number(rateSec) } : {}),
          ...(thinking ? { thinking } : {}),
          ...(model.trim() ? { model: model.trim() } : {}),
          summaryCli,
          ...(claudeEval && claudeEvalSupported ? { claudeEval: { enabled: true, runs: ceRuns, maxCostUsd: ceMaxCost } } : {}),
        },
      })
      setStarted(res.runs.map((r) => r.id))
      void recent.reload()
      void active.reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h1>Test</h1>

      <div className="panel stack">
        <div className="row">
          <label style={{ flexDirection: 'row', alignItems: 'center' }}>
            Skill&nbsp;
            <select value={skill} onChange={(e) => setParams(e.target.value ? { skill: e.target.value } : {})}>
              <option value="">Tất cả</option>
              {skills.data?.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          </label>
          <span className="grow" />
          <button onClick={() => setSelected(new Set(valid.map((s) => s.id)))}>Chọn tất cả</button>
          <button onClick={() => setSelected(new Set())}>Bỏ chọn</button>
        </div>
        {!suites.data ? (
          <span className="spinner" />
        ) : suites.data.length === 0 ? (
          <p className="muted">Chưa có test suite. <Link to="/suites">Tạo test suite</Link></p>
        ) : (
          <table>
            <thead>
              <tr><th /><th>Case</th><th>Skill</th><th>Prompt gốc</th><th>Loại prompt được phép</th></tr>
            </thead>
            <tbody>
              {suites.data.map((s) => (
                <tr key={s.id} className={s.valid ? 'clickable' : ''} onClick={() => s.valid && toggle(s.id)}>
                  <td><input type="checkbox" disabled={!s.valid} checked={selected.has(s.id)} readOnly /></td>
                  <td><strong>{s.id}</strong>{!s.valid && <span className="badge bad"> lỗi</span>}{s.title && <div className="muted">{s.title}</div>}</td>
                  <td>{s.skill}</td>
                  <td>{s.prompt}</td>
                  <td className="muted">{s.allowedCategories ? s.allowedCategories.map((c) => CATEGORY_LABEL[c]).join(', ') : 'tất cả'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="panel stack">
        <h2 style={{ margin: 0 }}>Số prompt mỗi loại (sinh mới mỗi lần TEST)</h2>
        <div className="grid">
          {CATEGORIES.map((c) => (
            <label key={c.id} className="stat" style={{ fontWeight: 400 }}>
              <span className="row" style={{ justifyContent: 'space-between' }}>
                <strong>{c.label}</strong>
                <span className={`badge ${c.expect === 'must' ? 'ok' : c.expect === 'must_not' ? 'bad' : ''}`}>{EXPECT_LABEL[c.expect]}</span>
              </span>
              <span className="l">{c.hint}</span>
              <input type="number" min={0} max={20} value={counts[c.id] ?? 0} onChange={(e) => setCounts({ ...counts, [c.id]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <div className="row">
          <label>
            Sinh prompt bằng
            <select value={generator} onChange={(e) => setGenerator(e.target.value as typeof generator)}>
              <option value="claude">Claude Code</option>
              <option value="codex">Codex</option>
              <option value="seed">Chỉ prompt gốc (không gọi CLI)</option>
            </select>
          </label>
          <label>Lặp mỗi prompt<input type="number" min={1} max={10} value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} style={{ width: 80 }} /></label>
          <label>Song song<input type="number" min={1} max={8} placeholder="theo Settings" value={concurrency} onChange={(e) => setConcurrency(e.target.value)} style={{ width: 120 }} /></label>
          <label>
            Giới hạn tốc độ
            <select value={rateSec} onChange={(e) => setRateSec(e.target.value)}>
              <option value="">Mặc định ({defaultRate}s)</option>
              {RATE_LIMIT_LEVELS.map((n) => <option key={n} value={n}>Nghỉ {n}s sau mỗi test · {RATE_LIMIT_HINT[n]}</option>)}
            </select>
          </label>
          <label>
            Thinking của Pi
            <select value={thinking} onChange={(e) => setThinking(e.target.value)}>
              <option value="">Theo Settings{settings.data?.runner.thinking ? ` (${settings.data.runner.thinking})` : ''}</option>
              {PI_THINKING_LEVELS.map((n) => <option key={n} value={n}>{n === 'off' ? 'off · ít token nhất, hạn chế 429' : n}</option>)}
            </select>
          </label>
          <label>
            Bộ prompt
            <select value={reuse} onChange={(e) => setReuse(e.target.value)}>
              <option value="">Sinh mới</option>
              {reusable.map((r) => <option key={r.id} value={r.id}>Dùng lại: {r.skill} · {when(r.createdAt)}</option>)}
            </select>
          </label>
          <label className="grow">Model Pi (provider/id, trống = theo Settings)<input value={model} onChange={(e) => setModel(e.target.value)} /></label>
        </div>
        <div className="stack" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <strong>Sau khi test xong</strong>
          <div className="row">
            <label style={{ flexDirection: 'row', alignItems: 'center', fontWeight: 400 }} title={claudeEvalSupported ? undefined : 'Claude Code trên máy không có `claude plugin eval`'}>
              <input type="checkbox" checked={claudeEval && claudeEvalSupported} disabled={!claudeEvalSupported} onChange={(e) => setClaudeEval(e.target.checked)} />
              &nbsp;Chạy thêm Claude eval (chỉ đánh giá, không sửa skill)
            </label>
            {claudeEval && claudeEvalSupported && (
              <>
                <label>Số lần mỗi nhánh<input type="number" min={1} max={5} value={ceRuns} onChange={(e) => setCeRuns(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} style={{ width: 90 }} /></label>
                <label>Trần chi phí (USD)<input type="number" min={0.1} max={50} step={0.1} value={ceMaxCost} onChange={(e) => setCeMaxCost(Math.max(0.1, Number(e.target.value) || 1))} style={{ width: 110 }} /></label>
              </>
            )}
            <label>
              Viết summary bằng
              <select value={summaryCli} onChange={(e) => setSummaryCli(e.target.value as typeof summaryCli)}>
                <option value="claude">Claude Code</option>
                <option value="codex">Codex</option>
                <option value="off">Không tạo summary</option>
              </select>
            </label>
          </div>
          {claudeEval && claudeEvalSupported && (
            <span className="muted">
              ≈ {claudeEvalExecutions(chosen.length, ceRuns)} lượt chạy model (mỗi case chạy có và không skill) cộng lượt chấm, tốn phí API; dừng khi chạm trần. Case cần tệp đầu vào hoặc check lệnh sẽ bị bỏ qua. Không đưa báo cáo lên claude.ai.
            </span>
          )}
          {!claudeEvalSupported && system.data && <span className="muted">Claude eval cần Claude Code bản có lệnh <code>claude plugin eval</code>.</span>}
        </div>
        <div className="row">
          <button className="primary" disabled={busy || selected.size === 0 || emptyCases.length > 0} onClick={() => void run()} style={{ padding: '8px 28px' }}>
            {busy ? <span className="spinner" /> : 'TEST'}
          </button>
          <span className="muted">
            {selected.size} case × {repeats} lần ≈ <strong>{totalTrials}</strong> trial (mỗi trial một container)
          </span>
        </div>
        {emptyCases.length > 0 && (
          <div className="notice">Không có prompt nào cho: {emptyCases.map((s) => s.id).join(', ')}. Chọn loại prompt mà case cho phép{reuse ? ' hoặc run nguồn có bộ prompt của case này' : ''}.</div>
        )}
        {error && <div className="error">{error}</div>}
      </div>

      {watching.map((id) => <RunProgress key={id} runId={id} />)}

      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Run gần đây</h2>
        {recent.data?.length ? (
          <table>
            <thead>
              <tr><th>Thời gian</th><th>Skill</th><th>Case</th><th>Trạng thái</th><th>Điểm</th></tr>
            </thead>
            <tbody>
              {recent.data.map((r) => (
                <tr key={r.id}>
                  <td><Link to={`/reports/${r.skill}/runs/${r.id}`}>{when(r.createdAt)}</Link></td>
                  <td>{r.skill}</td>
                  <td>{r.config.suites.length}</td>
                  <td>{statusBadge(r.status)}</td>
                  <td>{r.scores?.overall !== null && r.scores?.overall !== undefined ? <span className={`badge ${gradeClass(r.scores.grade)}`}>{r.scores.overall} · {r.scores.grade}</span> : insufficientData(r) ? <span className="muted">{INSUFFICIENT_LABEL}</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">Chưa có run.</p>
        )}
      </div>
    </section>
  )
}
