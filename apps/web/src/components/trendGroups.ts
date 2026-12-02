export interface TrendPointLike {
  runId: string
  overall: number | null
  skillHash: string | null
  model: string | null
}

export interface TrendSeries<P extends TrendPointLike> {
  key: string
  model: string
  skillHash: string
  points: P[]
}

export const UNKNOWN = 'không rõ'

/**
 * Tách các run thành series theo (model, skillHash) để không nối hai run không tương đương bằng một đường.
 * Run cũ thiếu metadata gom vào nhóm "không rõ". `model` lọc theo một model (null = tất cả).
 */
export function groupTrend<P extends TrendPointLike>(points: P[], model: string | null = null): TrendSeries<P>[] {
  const map = new Map<string, TrendSeries<P>>()
  for (const p of points) {
    if (p.overall === null) continue
    const m = p.model ?? UNKNOWN
    if (model !== null && m !== model) continue
    const h = p.skillHash ?? UNKNOWN
    const key = `${m}\u0000${h}`
    const s = map.get(key) ?? { key, model: m, skillHash: h, points: [] }
    s.points.push(p)
    map.set(key, s)
  }
  return [...map.values()]
}

export const trendModels = (points: TrendPointLike[]): string[] => [...new Set(points.filter((p) => p.overall !== null).map((p) => p.model ?? UNKNOWN))].sort()
