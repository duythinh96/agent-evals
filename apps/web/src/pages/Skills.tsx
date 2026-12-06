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

type FsEntry = FileSystemEntry

/** Đọc đệ quy cây thư mục thả vào; trả về tệp kèm đường dẫn tương đối. */
async function readEntry(entry: FsEntry, prefix: string): Promise<{ file: File; path: string }[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))
    return [{ file, path: `${prefix}${entry.name}` }]
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const out: { file: File; path: string }[] = []
  for (;;) {
    const batch = await new Promise<FsEntry[]>((res, rej) => reader.readEntries(res, rej))
    if (batch.length === 0) break
    for (const child of batch) out.push(...(await readEntry(child, `${prefix}${entry.name}/`)))
  }
  return out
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

  async function fromDrop(dt: DataTransfer) {
    const entries = [...dt.items].map((i) => i.webkitGetAsEntry())
    if (entries.some((e) => e?.isDirectory)) {
      try {
        const found = (await Promise.all(entries.filter((e): e is FsEntry => !!e).map((e) => readEntry(e, '')))).flat()
        const fd = new FormData()
        for (const f of found) fd.append('files', f.file)
        fd.append('paths', JSON.stringify(found.map((f) => f.path)))
        return void send(fd)
      } catch (e) {
        return setError(`Không đọc được thư mục: ${(e as Error).message}`)
      }
    }
    fromFiles(dt.files)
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
        if (e.dataTransfer.files.length) void fromDrop(e.dataTransfer)
      }}
    >
      <div className="row">
        <strong className="grow">Upload skill</strong>
        {busy && <span className="spinner" />}
        <button onClick={() => folderRef.current?.click()} disabled={busy}>Chọn thư mục</button>
        <button onClick={() => zipRef.current?.click()} disabled={busy}>Chọn .zip</button>
      </div>
      <span className="muted">Thư mục chứa SKILL.md (front matter có name, description) hoặc tệp .zip. Kéo thả thư mục hoặc .zip vào đây cũng được. Skill lưu ở data/skills/&lt;name&gt;/.</span>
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
  const suites = useApi<{ skill: string | null }[]>('/api/suites')
  const runs = useApi<{ skill: string; status: string; createdAt: string }[]>('/api/runs?limit=200')
  const cases = (name: string) => suites.data?.filter((x) => x.skill === name).length
  // Danh sách run sắp theo createdAt giảm dần: run đầu tiên của skill là lần gần nhất.
  const lastRun = (name: string) => runs.data?.find((r) => r.skill === name)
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
              <tr><th>Tên</th><th>Mô tả</th><th>Tệp</th><th>Test case</th><th>Lần chạy gần nhất</th><th>Cảnh báo</th></tr>
            </thead>
            <tbody>
              {data.map((s) => (
                <tr key={s.name} className="clickable" onClick={() => navigate(`/skills/${s.name}`)}>
                  <td><Link to={`/skills/${s.name}`}>{s.name}</Link></td>
                  <td>{s.description}</td>
                  <td>{s.files}</td>
                  <td>{cases(s.name) ?? '…'}</td>
                  <td>{!runs.data ? '…' : lastRun(s.name) ? `${new Date(lastRun(s.name)!.createdAt).toLocaleString()} · ${lastRun(s.name)!.status}` : <span className="muted">Chưa chạy</span>}</td>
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
