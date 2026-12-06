import { useEffect } from 'react'
import { Link } from 'react-router'
import { CATEGORY_LABEL, EXPECT_LABEL } from '../categories.ts'
import { secs, tokens, usd } from '../format.ts'
import { OUTCOME_LABEL, trialOutcome } from '../reportLogic.ts'
import type { TrialResult } from '../types.ts'
import { OutcomeBadge, ProcessCell, SuccessCell, TriggerCell, notApplicable } from './RunProgress.tsx'

/** Ngăn chi tiết một trial: prompt, lý do chấm từng tiêu chí, tool call đã dùng, câu trả lời cuối và link log. */
export function TrialDrawer({ trial: t, skill, onClose }: { trial: TrialResult; skill: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const outcome = trialOutcome(t)
  const log = (file: string) => `/api/runs/${t.runId}/trials/${encodeURIComponent(t.trialId)}/log?file=${file}`
  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`Chi tiết trial ${t.trialId}`}>
        <div className="row">
          <OutcomeBadge t={t} />
          <strong className="grow">{t.suite}</strong>
          <span className="badge">{CATEGORY_LABEL[t.category]}</span>
          <button onClick={onClose} aria-label="Đóng">✕</button>
        </div>
        <div className="muted">lần {t.repeat + 1} · {t.model ?? '?'} · {secs(t.durationMs)} · {usd(t.usage.costUsd)}</div>
        <div className="row" style={{ margin: '8px 0' }}>
          <Link to={`/reports/${skill}/runs/${t.runId}/trials/${encodeURIComponent(t.trialId)}`}>Trang đầy đủ</Link>
          <a href={log('events')} target="_blank" rel="noreferrer">events.jsonl</a>
          <a href={log('stderr')} target="_blank" rel="noreferrer">stderr</a>
          <a href={log('changes')} target="_blank" rel="noreferrer">thay đổi workspace</a>
        </div>

        <h3>Prompt</h3>
        <pre>{t.prompt}</pre>

        {outcome === 'infra' && (
          <div className="notice">Lỗi hạ tầng (provider/proxy hoặc môi trường chạy), không phải kết quả của skill nên không tính vào điểm. Có thể chạy lại từ trang run.</div>
        )}
        {t.error && <div className="error">{t.error}</div>}
        {t.parseWarnings.map((w) => <div key={w} className="notice">{w}</div>)}

        <h3>Lý do chấm</h3>
        <div className="panel stack">
          <div>
            <strong>Trigger</strong> · kỳ vọng {EXPECT_LABEL[t.expectTrigger]} · thực tế <TriggerCell t={t} />
            <div className="muted">
              {t.triggerEvidence
                ? `đọc SKILL.md ở tool call #${t.triggerEvidence.index + 1} (${t.triggerEvidence.tool})${t.skillUsed ? ', có dùng tiếp' : ', không dùng tiếp'}`
                : 'không có tool call đọc SKILL.md'}
            </div>
          </div>
          <div><strong>Success</strong> · <SuccessCell t={t} /></div>
          {t.successChecks.length > 0 && (
            <table>
              <tbody>
                {t.successChecks.map((c, i) => (
                  <tr key={i}>
                    <td style={{ width: 70 }}>{c.ok === null ? <span className="muted">N/A</span> : <span className={`badge ${c.ok ? 'ok' : 'bad'}`}>{c.ok ? 'đạt' : 'trượt'}</span>}</td>
                    <td>{c.name}{c.optional && <span className="muted"> (tùy chọn)</span>}{c.detail && <div className="muted" style={{ whiteSpace: 'pre-wrap' }}>{c.detail}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div>
            <strong>Process</strong> · {notApplicable(t) ? <span className="muted">không áp dụng</span> : <ProcessCell t={t} />}
            {t.process && !notApplicable(t) && (
              <div className="row" style={{ marginTop: 4 }}>
                {t.process.matched.map((s) => <span key={s} className="badge ok">✓ {s}</span>)}
                {t.process.missing.map((s) => <span key={s} className="badge bad">✗ {s}</span>)}
                {t.process.forbiddenHits.map((s) => <span key={s} className="badge bad">cấm: {s}</span>)}
              </div>
            )}
          </div>
          <div><strong>Hiệu quả</strong> · {t.efficiency === null ? 'N/A' : `${Math.round(t.efficiency * 100)}%`} <span className="muted">· {tokens(t.usage.totalTokens)} token · {t.turns} lượt · {t.retries} retry</span></div>
          <div className="muted">Kết quả tổng: {OUTCOME_LABEL[outcome]}</div>
        </div>

        <h3>Tool call ({t.toolCalls}{t.toolErrors ? `, ${t.toolErrors} lỗi` : ''})</h3>
        {t.steps.length === 0 ? (
          <p className="muted">Không có tool call.</p>
        ) : (
          <table>
            <tbody>
              {t.steps.map((s) => (
                <tr key={s.index} style={t.triggerEvidence?.index === s.index ? { background: 'var(--accent-soft)' } : undefined}>
                  <td>{s.index + 1}</td>
                  <td><code>{s.tool}</code>{s.isError && <span className="badge bad"> lỗi</span>}</td>
                  <td><code>{s.argsSummary}</code></td>
                  <td>{s.durationMs !== undefined ? secs(s.durationMs) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h3>Câu trả lời cuối</h3>
        <pre>{t.finalText || '(trống)'}</pre>
      </aside>
    </>
  )
}
