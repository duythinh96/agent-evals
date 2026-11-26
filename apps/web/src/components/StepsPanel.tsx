import { useEffect, useState } from 'react'
import { api } from '../api.ts'
import { useApi } from '../hooks/useApi.ts'
import type { Job, SkillSteps } from '../types.ts'
import { JobPanel } from './JobPanel.tsx'

/** Bước process trích từ SKILL.md: xem, trích lại (parser/Claude/Codex), sửa tay. */
export function StepsPanel({ skill }: { skill: string }) {
  const { data, reload } = useApi<{ hash: string; steps: SkillSteps | null }>(`/api/skills/${skill}/steps`)
  const [job, setJob] = useState<Job | null>(null)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const s = data?.steps
    setText(JSON.stringify(s ? { order: s.order, steps: s.steps, forbidden: s.forbidden } : { order: 'strict', steps: [], forbidden: [] }, null, 2))
  }, [data])

  async function extract(cli: 'parser' | 'claude' | 'codex') {
    setError(null)
    try {
      setJob(await api<Job>(`/api/skills/${skill}/steps/extract`, { method: 'POST', json: { cli } }))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function save() {
    setError(null)
    try {
      await api(`/api/skills/${skill}/steps`, { method: 'PUT', json: JSON.parse(text) })
      setEditing(false)
      void reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const s = data?.steps
  return (
    <div className="panel stack">
      <div className="row">
        <h2 style={{ margin: 0 }} className="grow">Bước process (tiêu chí Process 25%)</h2>
        {s && <span className="badge">{s.source}</span>}
        {s && <span className="badge">{s.order}</span>}
        <button onClick={() => void extract('parser')}>Parser</button>
        <button onClick={() => void extract('claude')}>Trích bằng Claude</button>
        <button onClick={() => void extract('codex')}>Trích bằng Codex</button>
        <button onClick={() => setEditing(!editing)}>{editing ? 'Đóng' : 'Sửa tay'}</button>
      </div>
      {!data ? (
        <span className="spinner" />
      ) : !s ? (
        <p className="muted" style={{ margin: 0 }}>
          Chưa có bước cho phiên bản {data.hash}. Parser cần danh sách đánh số có lệnh/tệp trong `code`; nếu không được, lúc chạy test app sẽ nhờ CLI sinh prompt trích bước.
        </p>
      ) : (
        <table>
          <thead>
            <tr><th>#</th><th>Bước</th><th>Tool</th><th>Regex trên args</th><th></th></tr>
          </thead>
          <tbody>
            {s.steps.map((x, i) => (
              <tr key={x.id}>
                <td>{i + 1}</td>
                <td>{x.id}{x.description && <div className="muted">{x.description}</div>}</td>
                <td><code>{x.match.tool}</code></td>
                <td><code>{x.match.argMatches ?? '—'}</code></td>
                <td>{x.optional && <span className="badge">tùy chọn</span>}</td>
              </tr>
            ))}
            {s.forbidden.map((x) => (
              <tr key={`f-${x.id}`}>
                <td>✘</td>
                <td>{x.id} <span className="badge bad">cấm</span></td>
                <td><code>{x.match.tool}</code></td>
                <td><code>{x.match.argMatches ?? '—'}</code></td>
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && (
        <>
          <textarea rows={14} value={text} onChange={(e) => setText(e.target.value)} />
          <div><button className="primary" onClick={() => void save()}>Lưu bước</button></div>
        </>
      )}
      {error && <div className="error">{error}</div>}
      {job && <JobPanel jobId={job.id} onDone={() => void reload()} />}
    </div>
  )
}
