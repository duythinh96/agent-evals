import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api.ts'
import { SkillLintPanel } from '../components/SkillLintPanel.tsx'
import { StepsPanel } from '../components/StepsPanel.tsx'
import { useApi } from '../hooks/useApi.ts'
import type { SkillSummary } from './Skills.tsx'

interface SkillDetail extends SkillSummary {
  content: string
  fileList: { path: string; size: number }[]
}

export function SkillDetailPage() {
  const { name = '' } = useParams()
  const navigate = useNavigate()
  const { data, error } = useApi<SkillDetail>(`/api/skills/${name}`)
  const [file, setFile] = useState<{ path: string; text: string } | null>(null)

  async function open(path: string) {
    if (path === 'SKILL.md') return setFile(null)
    try {
      const res = await fetch(`/api/skills/${name}/file?path=${encodeURIComponent(path)}`)
      const text = await res.text()
      setFile({ path, text: res.ok ? text : (JSON.parse(text) as { error: string }).error })
    } catch (e) {
      setFile({ path, text: (e as Error).message })
    }
  }

  async function remove() {
    if (!confirm(`Xóa skill ${name}? Test suite và report giữ nguyên.`)) return
    await api(`/api/skills/${name}`, { method: 'DELETE' })
    navigate('/skills')
  }

  if (error) return <div className="error">{error}</div>
  if (!data) return <span className="spinner" />
  return (
    <section>
      <div className="row">
        <h1 className="grow"><Link to="/skills">Skills</Link> / {data.name}</h1>
        <Link to={`/suites?skill=${name}`}>Test suites</Link>
        <Link to={`/test?skill=${name}`}>Test</Link>
        <Link to={`/reports/${name}`}>Report</Link>
        <button className="danger" onClick={() => void remove()}>Xóa</button>
      </div>
      <p>{data.description}</p>
      <p className="muted">hash {data.hash} · {data.files} tệp · {(data.bytes / 1024).toFixed(1)} KB · cập nhật {new Date(data.updatedAt).toLocaleString()}</p>
      {data.warnings.map((w) => <div key={w} className="notice" style={{ marginBottom: 8 }}>{w}</div>)}
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="panel" style={{ width: 260 }}>
          <strong>Tệp</strong>
          <div className="stack" style={{ marginTop: 8, gap: 2 }}>
            {data.fileList.map((f) => (
              <a key={f.path} href="#" onClick={(e) => (e.preventDefault(), void open(f.path))} style={{ fontWeight: (file?.path ?? 'SKILL.md') === f.path ? 700 : 400 }}>
                {f.path}
              </a>
            ))}
          </div>
        </div>
        <div className="panel grow" style={{ minWidth: 0 }}>
          <strong>{file?.path ?? 'SKILL.md'}</strong>
          <pre style={{ maxHeight: 600 }}>{file?.text ?? data.content}</pre>
        </div>
      </div>
      <SkillLintPanel skill={name} />
      <StepsPanel skill={name} />
    </section>
  )
}
