import { useEffect, useState } from 'react'
import { api, ApiError } from '../api.ts'
import { JobPanel, useLatestJob } from '../components/JobPanel.tsx'
import { RATE_LIMIT_HINT, RATE_LIMIT_LEVELS } from '../categories.ts'
import { useApi } from '../hooks/useApi.ts'
import type { PiConfigView, RunnerConfig } from '../types.ts'

interface SystemInfo {
  docker: { ok: boolean; version?: string; error?: string }
  cli: { pi: string | null; claude: string | null; codex: string | null }
}

const pretty = (v: unknown) => JSON.stringify(v ?? {}, null, 2)
const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean)

function errorText(e: unknown): string {
  if (e instanceof ApiError && Array.isArray(e.details)) return `${e.message}\n${(e.details as { path: string; message: string }[]).map((d) => `• ${d.path}: ${d.message}`).join('\n')}`
  return (e as Error).message
}

export function SettingsPage() {
  const sys = useApi<SystemInfo>('/api/system')
  const cfg = useApi<PiConfigView>('/api/settings')
  const [settingsText, setSettingsText] = useState('')
  const [modelsText, setModelsText] = useState('')
  const [runner, setRunner] = useState<RunnerConfig | null>(null)
  const [installText, setInstallText] = useState('')
  const [authText, setAuthText] = useState('')
  const [envRows, setEnvRows] = useState<{ key: string; value: string }[]>([])
  const [includeAuth, setIncludeAuth] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const build = useLatestJob('image-build')
  const verify = useLatestJob('verify')
  const [cleanup, setCleanup] = useState<string | null>(null)

  useEffect(() => {
    if (!cfg.data) return
    setSettingsText(pretty(cfg.data.settings))
    setModelsText(cfg.data.models ? pretty(cfg.data.models) : '')
    setRunner(cfg.data.runner)
    setInstallText(cfg.data.runner.installCommands.join('\n'))
    setEnvRows([])
  }, [cfg.data])

  async function save() {
    setMsg(null)
    try {
      const settings = JSON.parse(settingsText || '{}')
      const models = modelsText.trim() ? JSON.parse(modelsText) : null
      const env = Object.fromEntries(envRows.filter((r) => r.key.trim()).map((r) => [r.key.trim(), r.value]))
      await api('/api/settings', {
        method: 'PUT',
        json: {
          settings,
          models,
          runner: { ...runner!, installCommands: lines(installText) },
          ...(authText.trim() ? { auth: authText } : {}),
          ...(Object.keys(env).length ? { env } : {}),
        },
      })
      setAuthText('')
      setMsg({ ok: true, text: 'Đã lưu vào data/config/pi/' })
      await cfg.reload()
    } catch (e) {
      setMsg({ ok: false, text: e instanceof SyntaxError ? `JSON không hợp lệ: ${e.message}` : errorText(e) })
    }
  }

  async function importHost() {
    setMsg(null)
    try {
      const r = await api<{ copied: string[] }>('/api/settings/import-host', { method: 'POST', json: { includeAuth } })
      setMsg({ ok: true, text: `Đã nhập: ${r.copied.join(', ')}` })
      await cfg.reload()
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) })
    }
  }

  async function startJob(path: string, body: unknown, set: (j: never) => void) {
    try {
      set((await api(path, { method: 'POST', json: body })) as never)
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) })
    }
  }

  async function runCleanup() {
    setCleanup('…')
    try {
      const r = await api<{ containers: number; tmpDirs: number; images: number; jobs: number }>('/api/maintenance/cleanup', { method: 'POST' })
      setCleanup(`Đã xóa ${r.containers} container, ${r.tmpDirs} thư mục tạm, ${r.jobs} job cũ, ${r.images} image cũ`)
    } catch (e) {
      setCleanup((e as Error).message)
    }
  }

  const c = cfg.data
  const set = <K extends keyof RunnerConfig>(k: K, v: RunnerConfig[K]) => setRunner((r) => (r ? { ...r, [k]: v } : r))
  const num = (v: string) => (v === '' ? undefined : Number(v))

  return (
    <section>
      <h1>Settings</h1>

      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Môi trường</h2>
        {sys.data ? (
          <div className="row">
            <span>Docker: {sys.data.docker.ok ? <span className="badge ok">{sys.data.docker.version}</span> : <span className="badge bad">{sys.data.docker.error ?? 'không chạy'}</span>}</span>
            {(['pi', 'claude', 'codex'] as const).map((k) => (
              <span key={k}>
                {k}: {sys.data!.cli[k] ? <span className="badge ok">{sys.data!.cli[k]}</span> : <span className="badge bad">không thấy</span>}
              </span>
            ))}
            <button onClick={() => void sys.reload()}>Làm mới</button>
          </div>
        ) : (
          <span className="spinner" />
        )}
      </div>

      {cfg.error && <div className="error">{cfg.error}</div>}
      {msg && <div className={msg.ok ? 'notice' : 'error'} style={{ marginBottom: 12 }}>{msg.text}</div>}

      {c && runner && (
        <>
          <div className="panel stack">
            <div className="row">
              <h2 style={{ margin: 0 }} className="grow">Cấu hình Pi</h2>
              <label className="row" style={{ flexDirection: 'row', fontWeight: 400 }}>
                <input type="checkbox" checked={includeAuth} onChange={(e) => setIncludeAuth(e.target.checked)} /> kèm auth.json
              </label>
              <button onClick={() => void importHost()}>Nhập từ ~/.pi/agent</button>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              Lưu local ở <code>data/config/pi/</code> (không commit). Khi chạy test, các tệp này được copy vào <code>/root/.pi/agent</code> của container và mất cùng container.
            </p>
            <label>
              settings.json
              <textarea rows={10} value={settingsText} onChange={(e) => setSettingsText(e.target.value)} />
            </label>
            <label>
              models.json (tùy chọn)
              <textarea rows={6} value={modelsText} onChange={(e) => setModelsText(e.target.value)} placeholder="{}" />
            </label>
            <label>
              auth.json {c.auth.present ? <span className="badge ok">đã có</span> : <span className="badge warn">chưa có</span>}
              <textarea rows={2} value={authText} onChange={(e) => setAuthText(e.target.value)} placeholder="Dán nội dung auth.json để thay (để trống = giữ nguyên)" />
            </label>
            {c.auth.present && (
              <div>
                <button className="danger" onClick={() => void api('/api/settings', { method: 'PUT', json: { auth: null } }).then(cfg.reload)}>Xóa auth.json</button>
              </div>
            )}
            <div className="stack">
              <strong>Biến môi trường cho Pi (API key…)</strong>
              {c.envKeys.length > 0 && (
                <div className="row">
                  {c.envKeys.map((k) => (
                    <span key={k} className="badge">
                      {k}{' '}
                      <a href="#" onClick={(e) => (e.preventDefault(), void api('/api/settings', { method: 'PUT', json: { env: { [k]: '' } } }).then(cfg.reload))}>×</a>
                    </span>
                  ))}
                </div>
              )}
              {envRows.map((r, i) => (
                <div className="row" key={i}>
                  <input placeholder="TÊN_BIẾN" value={r.key} onChange={(e) => setEnvRows(envRows.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
                  <input className="grow" type="password" placeholder="giá trị" value={r.value} onChange={(e) => setEnvRows(envRows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                </div>
              ))}
              <div>
                <button onClick={() => setEnvRows([...envRows, { key: '', value: '' }])}>+ Thêm biến</button>
              </div>
            </div>
          </div>

          <div className="panel stack">
            <h2 style={{ margin: 0 }}>Runner (image Docker)</h2>
            <div className="row">
              <label>Pi version<input value={runner.piVersion} onChange={(e) => set('piVersion', e.target.value)} /></label>
              <label className="grow">Base image<input value={runner.baseImage} onChange={(e) => set('baseImage', e.target.value)} /></label>
              <label className="grow">Gói apt<input value={runner.aptPackages.join(' ')} onChange={(e) => set('aptPackages', e.target.value.split(/\s+/).filter(Boolean))} /></label>
            </div>
            <label>
              Lệnh cài đặt (mỗi dòng một lệnh → một RUN trong Dockerfile)
              <textarea rows={4} value={installText} onChange={(e) => setInstallText(e.target.value)} />
            </label>
            <div className="row">
              <label className="grow">Model (provider/id, trống = theo settings.json)<input value={runner.model ?? ''} onChange={(e) => set('model', e.target.value || undefined)} /></label>
              <label className="grow">Tham số thêm cho pi (cách nhau bởi dấu cách)<input value={runner.piArgs.join(' ')} onChange={(e) => set('piArgs', e.target.value.split(/\s+/).filter(Boolean))} /></label>
            </div>
            <div className="row">
              <label>Song song<input type="number" min={1} max={8} value={runner.concurrency} onChange={(e) => set('concurrency', Number(e.target.value))} /></label>
              <label>Thinking của Pi
                <select value={runner.thinking ?? ''} onChange={(e) => set('thinking', (e.target.value || undefined) as RunnerConfig['thinking'])}>
                  <option value="">Mặc định của model</option>
                  <option value="off">off (ít token, ít request hơn)</option>
                  {(['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const).map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
              <label>Giới hạn tốc độ (nghỉ sau mỗi test)
                <select value={runner.rateLimitSec} onChange={(e) => set('rateLimitSec', Number(e.target.value) as 10 | 20 | 30 | 60)}>
                  {RATE_LIMIT_LEVELS.map((n) => <option key={n} value={n}>{n} giây · {RATE_LIMIT_HINT[n]}</option>)}
                </select>
              </label>
              <label>Thử lại khi 429/502/503<input type="number" min={0} max={20} value={runner.transientRetries} onChange={(e) => set('transientRetries', Number(e.target.value))} /></label>
              <label>Timeout (giây)<input type="number" value={runner.timeoutSec} onChange={(e) => set('timeoutSec', Number(e.target.value))} /></label>
              <label>Memory<input value={runner.memory} onChange={(e) => set('memory', e.target.value)} /></label>
              <label>CPUs<input value={runner.cpus} onChange={(e) => set('cpus', e.target.value)} /></label>
              <label className="row" style={{ flexDirection: 'row', fontWeight: 400 }}>
                <input type="checkbox" checked={runner.rewriteLocalhost} onChange={(e) => set('rewriteLocalhost', e.target.checked)} /> đổi localhost → host.docker.internal
              </label>
            </div>
            <div className="row">
              <strong>Budget mặc định:</strong>
              <label>Token<input type="number" value={runner.defaultBudget.maxTokens ?? ''} onChange={(e) => set('defaultBudget', { ...runner.defaultBudget, maxTokens: num(e.target.value) })} /></label>
              <label>Chi phí $<input type="number" step="0.01" value={runner.defaultBudget.maxCostUsd ?? ''} onChange={(e) => set('defaultBudget', { ...runner.defaultBudget, maxCostUsd: num(e.target.value) })} /></label>
              <label>Thời gian (s)<input type="number" value={runner.defaultBudget.maxDurationSec ?? ''} onChange={(e) => set('defaultBudget', { ...runner.defaultBudget, maxDurationSec: num(e.target.value) })} /></label>
              <label>Tool call<input type="number" value={runner.defaultBudget.maxToolCalls ?? ''} onChange={(e) => set('defaultBudget', { ...runner.defaultBudget, maxToolCalls: num(e.target.value) })} /></label>
            </div>
            <div className="row">
              <strong>Dọn dẹp:</strong>
              <label>Giữ log .tmp (ngày)<input type="number" value={runner.retention.tmpDays} onChange={(e) => set('retention', { ...runner.retention, tmpDays: Number(e.target.value) })} /></label>
              <label>Giữ job (ngày)<input type="number" value={runner.retention.jobDays} onChange={(e) => set('retention', { ...runner.retention, jobDays: Number(e.target.value) })} /></label>
              <label>Container tối đa (phút)<input type="number" value={runner.retention.containerMaxAgeMin} onChange={(e) => set('retention', { ...runner.retention, containerMaxAgeMin: Number(e.target.value) })} /></label>
            </div>
          </div>

          <div className="row" style={{ marginBottom: 16 }}>
            <button className="primary" onClick={() => void save()}>Lưu</button>
            <button onClick={() => void cfg.reload()}>Hoàn tác</button>
          </div>

          <div className="panel stack">
            <div className="row">
              <h2 style={{ margin: 0 }} className="grow">Image</h2>
              <code>{c.imageTag}</code>
              {c.imageExists ? <span className="badge ok">đã build</span> : <span className="badge warn">chưa build</span>}
            </div>
            <p className="muted" style={{ margin: 0 }}>Lưu trước khi build: tag đổi theo Dockerfile sinh từ cấu hình runner. Verify chạy pi trong container mới để kiểm tra Pi, package (pi-ext) và (tùy chọn) gọi model.</p>
            <div className="row">
              <button onClick={() => void startJob('/api/settings/build', {}, build.setJob)}>Build image</button>
              <button onClick={() => void startJob('/api/settings/build', { noCache: true }, build.setJob)}>Build lại (no cache)</button>
              <button onClick={() => void startJob('/api/settings/verify', {}, verify.setJob)}>Kiểm tra</button>
              <button onClick={() => void startJob('/api/settings/verify', { probeModel: true }, verify.setJob)}>Kiểm tra + gọi model</button>
            </div>
            {build.job && <JobPanel jobId={build.job.id} onDone={() => void cfg.reload()} />}
            {verify.job && <JobPanel jobId={verify.job.id} />}
          </div>

          <div className="panel row">
            <strong>Dọn dẹp</strong>
            <span className="muted grow">Xóa container agent-evals còn sót, log .tmp và job quá hạn, image runner cũ.</span>
            <button onClick={() => void runCleanup()}>Dọn ngay</button>
            {cleanup && <span>{cleanup}</span>}
          </div>
        </>
      )}
    </section>
  )
}
