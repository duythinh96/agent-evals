import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api.ts'
import { CATEGORIES, EXPECT_LABEL } from '../categories.ts'
import { statusBadge } from '../components/JobPanel.tsx'
import { RunProgress } from '../components/RunProgress.tsx'
import { gradeClass, when } from '../format.ts'
import { useApi } from '../hooks/useApi.ts'
import type { PromptCategory, RunReport } from '../types.ts'
import type { SkillSummary } from './Skills.tsx'

interface SuiteSummary {
  id: string
  skill: string | null
  title: string | null
  prompt: string | null
  valid: boolean
}

const DEFAULT_COUNTS: Partial<Record<PromptCategory, number>> = { canonical: 1, paraphrase: 1, near_miss: 1, irrelevant: 1 }

export function TestPage() {
  const [params, setParams] = useSearchParams()
  const skill = params.get('skill') ?? ''
  const skills = useApi<SkillSummary[]>('/api/skills')
  const suites = useApi<SuiteSummary[]>(`/api/suites${skill ? `?skill=${skill}` : ''}`)
  const recent = useApi<RunReport[]>('/api/runs?limit=10', 5000)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [counts, setCounts] = useState(DEFAULT_COUNTS)
  const [repeats, setRepeats] = useState(1)
  const [generator, setGenerator] = useState<'claude' | 'codex' | 'seed'>('claude')
  const [concurrency, setConcurrency] = useState('')
  const [model, setModel] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [started, setStarted] = useState<string[]>([])

  useEffect(() => setSelected(new Set()), [skill])

  const valid = suites.data?.filter((s) => s.valid) ?? []
  const perCase = generator === 'seed' ? (counts.canonical ? 1 : 0) + (counts.explicit ? 1 : 0) : Object.values(counts).reduce((a, n) => a + (n ?? 0), 0)
  const totalTrials = selected.size * perCase * repeats
  const running = useMemo(() => recent.data?.filter((r) => r.status === 'running' || r.status === 'queued').map((r) => r.id) ?? [], [recent.data])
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
          ...(concurrency ? { concurrency: Number(concurrency) } : {}),
          ...(model.trim() ? { model: model.trim() } : {}),
        },
      })
      setStarted(res.runs.map((r) => r.id))
      void recent.reload()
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
              <tr><th /><th>Case</th><th>Skill</th><th>Prompt gốc</th></tr>
            </thead>
            <tbody>
              {suites.data.map((s) => (
                <tr key={s.id} className={s.valid ? 'clickable' : ''} onClick={() => s.valid && toggle(s.id)}>
                  <td><input type="checkbox" disabled={!s.valid} checked={selected.has(s.id)} readOnly /></td>
                  <td><strong>{s.id}</strong>{!s.valid && <span className="badge bad"> lỗi</span>}{s.title && <div className="muted">{s.title}</div>}</td>
                  <td>{s.skill}</td>
                  <td>{s.prompt}</td>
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
          <label className="grow">Model Pi (provider/id, trống = theo Settings)<input value={model} onChange={(e) => setModel(e.target.value)} /></label>
        </div>
        <div className="row">
          <button className="primary" disabled={busy || selected.size === 0 || perCase === 0} onClick={() => void run()} style={{ padding: '8px 28px' }}>
            {busy ? <span className="spinner" /> : 'TEST'}
          </button>
          <span className="muted">
            {selected.size} case × {perCase} prompt × {repeats} lần ≈ <strong>{totalTrials}</strong> trial (mỗi trial một container)
          </span>
        </div>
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
                  <td>{r.scores?.overall !== null && r.scores?.overall !== undefined ? <span className={`badge ${gradeClass(r.scores.grade)}`}>{r.scores.overall} · {r.scores.grade}</span> : '—'}</td>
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
