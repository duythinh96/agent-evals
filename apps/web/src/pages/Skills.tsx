import { useRef, useState } from 'react'
import { Link, Route, Routes, useNavigate } from 'react-router'
import { ApiError } from '../api.ts'
import { useApi } from '../hooks/useApi.ts'
import { SkillDetailPage } from './SkillDetail.tsx'

export interface SkillSummary {
  name: string
  description: string
  hash: string
  files: number
  bytes: number
  warnings: string[]
  updatedAt: string
}

async function upload(fd: FormData, overwrite: boolean): Promise<SkillSummary> {
  const res = await fetch(`/api/skills${overwrite ? '?overwrite=1' : ''}`, { method: 'POST', body: fd })
  const data = await res.json()
  if (!res.ok) throw new ApiError(res.status, data.error, data.details)
  return data
}

function UploadPanel({ onDone }: { onDone: (s: SkillSummary) => void }) {
  const folderRef = useRef<HTMLInputElement>(null)
  const zipRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<FormData | null>(null)
  const [drag, setDrag] = useState(false)

  async function send(fd: FormData, overwrite = false) {
    setBusy(true)
    setError(null)
    try {
      const s = await upload(fd, overwrite)
      setPending(null)
      onDone(s)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setPending(fd)
        setError(`${e.message}. Ghi đè?`)
      } else setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function fromFiles(files: FileList | File[]) {
    const list = [...files]
    if (list.length === 1 && list[0]!.name.endsWith('.zip')) {
      const fd = new FormData()
      fd.append('zip', list[0]!)
      return void send(fd)
    }
    const fd = new FormData()
    const paths: string[] = []
    for (const f of list) {
      fd.append('files', f)
      paths.push((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name)
    }
    fd.append('paths', JSON.stringify(paths))
    void send(fd)
  }

  return (
    <div
      className="panel stack"
      style={{ borderStyle: 'dashed', borderColor: drag ? 'var(--accent)' : undefined }}
      onDragOver={(e) => (e.preventDefault(), setDrag(true))}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (e.dataTransfer.files.length) fromFiles(e.dataTransfer.files)
      }}
    >
      <div className="row">
        <strong className="grow">Upload skill</strong>
        {busy && <span className="spinner" />}
        <button onClick={() => folderRef.current?.click()} disabled={busy}>Chọn thư mục</button>
        <button onClick={() => zipRef.current?.click()} disabled={busy}>Chọn .zip</button>
      </div>
      <span className="muted">Thư mục chứa SKILL.md (front matter có name, description) hoặc tệp .zip. Kéo thả .zip vào đây cũng được. Skill lưu ở data/skills/&lt;name&gt;/.</span>
      <input ref={folderRef} type="file" hidden multiple {...({ webkitdirectory: '' } as object)} onChange={(e) => e.target.files && fromFiles(e.target.files)} />
      <input ref={zipRef} type="file" hidden accept=".zip" onChange={(e) => e.target.files && fromFiles(e.target.files)} />
      {error && (
        <div className="error row">
          <span className="grow">{error}</span>
          {pending && <button onClick={() => void send(pending, true)}>Ghi đè</button>}
        </div>
      )}
    </div>
  )
}

function SkillList() {
  const { data, error, reload } = useApi<SkillSummary[]>('/api/skills')
  const navigate = useNavigate()
  return (
    <section>
      <h1>Skills</h1>
      <UploadPanel onDone={(s) => (void reload(), navigate(`/skills/${s.name}`))} />
      {error && <div className="error">{error}</div>}
      <div className="panel">
        {!data ? (
          <span className="spinner" />
        ) : data.length === 0 ? (
          <p className="muted">Chưa có skill nào.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Tên</th><th>Mô tả</th><th>Tệp</th><th>Cảnh báo</th></tr>
            </thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.name} className="clickable" onClick={() => navigate(`/skills/${s.name}`)}>
                  <td><Link to={`/skills/${s.name}`}>{s.name}</Link></td>
                  <td>{s.description}</td>
                  <td>{s.files}</td>
                  <td>{s.warnings.map((w) => <div key={w} className="badge warn">{w}</div>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

export function SkillsPage() {
  return (
    <Routes>
      <Route index element={<SkillList />} />
      <Route path=":name" element={<SkillDetailPage />} />
    </Routes>
  )
}
