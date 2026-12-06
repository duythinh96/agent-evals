import { useState } from 'react'
import { api } from '../api.ts'

interface LintItem {
  severity: 'error' | 'warning' | 'info'
  id: string
  message: string
  fix?: string
  file?: string
}
interface LintResult {
  ok: boolean
  errors: number
  warnings: number
  items: LintItem[]
}

const BADGE: Record<LintItem['severity'], string> = { error: 'bad', warning: 'warn', info: '' }
const LABEL: Record<LintItem['severity'], string> = { error: 'Lỗi', warning: 'Cảnh báo', info: 'Gợi ý' }

/** Kiểm tra tĩnh SKILL.md bằng agent-skill-evals: không gọi agent, không tốn token. */
export function SkillLintPanel({ skill }: { skill: string }) {
  const [result, setResult] = useState<LintResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setError(null)
    try {
      setResult(await api<LintResult>(`/api/skills/${skill}/lint`, { method: 'POST' }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel stack" style={{ marginTop: 12 }}>
      <div className="row">
        <strong className="grow">Kiểm tra skill</strong>
        {result && <span className={`badge ${result.ok ? 'ok' : 'bad'}`}>{result.errors} lỗi · {result.warnings} cảnh báo</span>}
        <button onClick={() => void run()} disabled={busy}>{busy ? 'Đang kiểm tra…' : 'Kiểm tra skill'}</button>
      </div>
      <span className="muted">Kiểm tra chất lượng SKILL.md (mô tả có ranh giới không dùng, độ dài, tệp tham chiếu) bằng agent-skill-evals. Không gọi agent.</span>
      {error && <div className="error">{error}</div>}
      {result && result.items.length === 0 && <div className="notice">Không có vấn đề nào.</div>}
      {result && result.items.length > 0 && (
        <table>
          <thead>
            <tr><th style={{ width: 90 }}>Mức</th><th>Nội dung</th><th>Cách sửa</th></tr>
          </thead>
          <tbody>
            {result.items.map((i, n) => (
              <tr key={`${i.id}-${n}`}>
                <td><span className={`badge ${BADGE[i.severity]}`}>{LABEL[i.severity]}</span></td>
                <td>
                  {i.message}
                  <div className="muted">{i.id}{i.file ? ` · ${i.file}` : ''}</div>
                </td>
                <td>{i.fix ?? <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
