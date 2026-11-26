import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, ApiError } from '../api.ts'
import { JobPanel } from '../components/JobPanel.tsx'
import { useApi } from '../hooks/useApi.ts'
import type { Job } from '../types.ts'
import type { SkillSummary } from './Skills.tsx'

interface SuiteSummary {
  id: string
  skill: string | null
  case: string | null
  title: string | null
  prompt: string | null
  valid: boolean
  errors: string[]
  files: number
  updatedAt: string
}

interface SuiteDetail extends SuiteSummary {
  index: unknown
  fileList: { path: string; size: number }[]
}

function SuiteView({ id, onChanged }: { id: string; onChanged: () => void }) {
  const { data, error, reload } = useApi<SuiteDetail>(`/api/suites/${id}`)
  const [text, setText] = useState('')
  const [file, setFile] = useState<{ path: string; text: string } | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (data) setText(JSON.stringify(data.index, null, 2))
    setFile(null)
    setMsg(null)
  }, [data])

  async function save() {
    try {
      await api(`/api/suites/${id}`, { method: 'PUT', json: JSON.parse(text) })
      setMsg({ ok: true, text: 'Đã lưu' })
      onChanged()
      void reload()
    } catch (e) {
      const details = e instanceof ApiError && Array.isArray(e.details) ? `\n${(e.details as { message: string }[]).map((d) => `• ${d.message}`).join('\n')}` : ''
      setMsg({ ok: false, text: `${(e as Error).message}${details}` })
    }
  }

  async function open(path: string) {
    const res = await fetch(`/api/suites/${id}/file?path=${encodeURIComponent(path)}`)
    setFile({ path, text: await res.text() })
  }

  async function remove() {
    if (!confirm(`Xóa suite ${id}?`)) return
    await api(`/api/suites/${id}`, { method: 'DELETE' })
    onChanged()
  }

  if (error) return <div className="error">{error}</div>
  if (!data) return <span className="spinner" />
  return (
    <div className="panel stack">
      <div className="row">
        <strong className="grow">{id}</strong>
        {data.valid ? <span className="badge ok">hợp lệ</span> : <span className="badge bad">lỗi</span>}
        <button className="danger" onClick={() => void remove()}>Xóa</button>
      </div>
      {data.errors.map((e) => <div key={e} className="error">{e}</div>)}
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="stack" style={{ width: 220, gap: 2 }}>
          {data.fileList.map((f) => (
            <a key={f.path} href="#" onClick={(e) => (e.preventDefault(), f.path === 'index.json' ? setFile(null) : void open(f.path))}>
              {f.path}
            </a>
          ))}
        </div>
        <div className="grow stack" style={{ minWidth: 0 }}>
          {file ? (
            <>
              <strong>{file.path}</strong>
              <pre>{file.text}</pre>
            </>
          ) : (
            <>
              <textarea rows={18} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="row">
                <button className="primary" onClick={() => void save()}>Lưu index.json</button>
                {msg && <span className={msg.ok ? 'badge ok' : 'error'}>{msg.text}</span>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function TestSuitesPage() {
  const [params, setParams] = useSearchParams()
  const skillFilter = params.get('skill') ?? ''
  const skills = useApi<SkillSummary[]>('/api/skills')
  const suites = useApi<SuiteSummary[]>(`/api/suites${skillFilter ? `?skill=${skillFilter}` : ''}`)
  const jobs = useApi<Job[]>('/api/jobs?kind=suite-gen&limit=5')
  const [selected, setSelected] = useState<string | null>(null)
  const [genSkill, setGenSkill] = useState(skillFilter)
  const [cli, setCli] = useState<'claude' | 'codex'>('claude')
  const [count, setCount] = useState('')
  const [request, setRequest] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!genSkill && skills.data?.[0]) setGenSkill(skillFilter || skills.data[0].name)
  }, [skills.data, genSkill, skillFilter])

  async function submit() {
    setError(null)
    try {
      await api('/api/suites/generate', { method: 'POST', json: { skill: genSkill, cli, request, ...(count ? { count: Number(count) } : {}) } })
      setRequest('')
      void jobs.reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const running = jobs.data?.filter((j) => j.status === 'running' || j.status === 'queued') ?? []
  const recent = jobs.data?.filter((j) => !running.includes(j)).slice(0, 2) ?? []

  return (
    <section>
      <h1>Test suites</h1>
      <div className="panel">
        <div className="row" style={{ marginBottom: 8 }}>
          <label style={{ flexDirection: 'row', alignItems: 'center' }}>
            Skill&nbsp;
            <select value={skillFilter} onChange={(e) => (setParams(e.target.value ? { skill: e.target.value } : {}), setSelected(null))}>
              <option value="">Tất cả</option>
              {skills.data?.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          </label>
          <span className="muted">data/testsuites/&lt;skill&gt;-&lt;case&gt;/index.json</span>
        </div>
        {!suites.data ? (
          <span className="spinner" />
        ) : suites.data.length === 0 ? (
          <p className="muted">Chưa có test suite. Tạo bằng Claude/Codex ở dưới.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Suite</th><th>Skill</th><th>Prompt gốc</th><th>Tệp</th><th></th></tr>
            </thead>
            <tbody>
              {suites.data.map((s) => (
                <tr key={s.id} className="clickable" onClick={() => setSelected(selected === s.id ? null : s.id)} style={selected === s.id ? { background: 'var(--accent-soft)' } : undefined}>
                  <td><strong>{s.id}</strong>{s.title && <div className="muted">{s.title}</div>}</td>
                  <td>{s.skill}</td>
                  <td>{s.prompt}</td>
                  <td>{s.files}</td>
                  <td>{s.valid ? <span className="badge ok">hợp lệ</span> : <span className="badge bad" title={s.errors.join('\n')}>lỗi</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selected && <SuiteView id={selected} onChanged={() => (void suites.reload(), setSelected((s) => (suites.data?.some((x) => x.id === s) ? s : null)))} />}

      <div className="panel stack">
        <h2 style={{ margin: 0 }}>Tạo test suite bằng agent CLI</h2>
        <div className="row">
          <label>
            Skill
            <select value={genSkill} onChange={(e) => setGenSkill(e.target.value)}>
              {skills.data?.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          </label>
          <label>
            CLI
            <select value={cli} onChange={(e) => setCli(e.target.value as 'claude' | 'codex')}>
              <option value="claude">Claude Code</option>
              <option value="codex">Codex</option>
            </select>
          </label>
          <label>
            Số case
            <input type="number" min={1} max={10} placeholder="1–3" value={count} onChange={(e) => setCount(e.target.value)} style={{ width: 80 }} />
          </label>
        </div>
        <textarea rows={4} placeholder="Mô tả case muốn test, ví dụ: tệp CSV hợp lệ, tệp rỗng, tệp có dấu phẩy trong ngoặc kép…" value={request} onChange={(e) => setRequest(e.target.value)} />
        <div className="row">
          <button className="primary" disabled={!genSkill} onClick={() => void submit()}>Submit</button>
          <span className="muted">Chạy nền ở server: chuyển trang hay đóng tab không làm mất job.</span>
        </div>
        {error && <div className="error">{error}</div>}
        {[...running, ...recent].map((j) => (
          <JobPanel key={j.id} jobId={j.id} compact={!running.includes(j)} onDone={() => (void suites.reload(), void jobs.reload())} />
        ))}
      </div>
    </section>
  )
}
