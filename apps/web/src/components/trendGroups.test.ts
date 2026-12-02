import { describe, expect, it } from 'vitest'
import { UNKNOWN, groupTrend, trendModels } from './trendGroups.ts'

const p = (runId: string, model: string | null, skillHash: string | null, overall: number | null = 80) => ({ runId, model, skillHash, overall })

describe('groupTrend', () => {
  const points = [p('a', 'm1', 'h1'), p('b', 'm2', 'h1'), p('c', 'm1', 'h2'), p('d', 'm1', 'h1'), p('e', null, null), p('f', 'm1', 'h1', null)]

  it('never joins runs with a different model or skill hash', () => {
    const groups = groupTrend(points).map((g) => [g.model, g.skillHash, g.points.map((x) => x.runId)])
    expect(groups).toEqual([
      ['m1', 'h1', ['a', 'd']],
      ['m2', 'h1', ['b']],
      ['m1', 'h2', ['c']],
      [UNKNOWN, UNKNOWN, ['e']],
    ])
  })

  it('filters by model and lists models including legacy runs without metadata', () => {
    expect(groupTrend(points, 'm1').flatMap((g) => g.points.map((x) => x.runId))).toEqual(['a', 'd', 'c'])
    expect(trendModels(points)).toEqual(['m1', 'm2', UNKNOWN].sort())
  })
})
