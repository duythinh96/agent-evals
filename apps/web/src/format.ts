import type { CriterionScore } from './types.ts'

export const pct = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? '—' : `${v.toFixed(digits)}%`)
export const score = (c: CriterionScore | null | undefined) => (c ? c.score.toFixed(1) : 'N/A')
export const usd = (v: number) => (v === 0 ? '$0' : v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(2)}`)
export const secs = (ms: number) => (ms < 1000 ? `${ms}ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : `${(ms / 60_000).toFixed(1)}m`)
export const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n))
export const when = (iso: string) => new Date(iso).toLocaleString()

export function gradeClass(g: string | null | undefined) {
  return g === 'A' || g === 'B' ? 'ok' : g === 'C' ? '' : g === 'D' ? 'warn' : g ? 'bad' : ''
}
