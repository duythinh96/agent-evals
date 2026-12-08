import { describe, expect, it } from 'vitest'
import type { EvalRecord } from './types.ts'
import { claudeEvalExecutions, deltaText, recordRows, scoreText, summaryToMarkdown } from './summaryLogic.ts'

const rec = (over: Partial<EvalRecord>): EvalRecord => ({
  runId: 'r', skill: 's', source: 'pi', case: 'a', passed: true, score: 1, scoreWithout: null, delta: null, runs: 1, detail: { reasons: [], prompts: [] }, createdAt: 'now', ...over,
})

describe('summaryLogic', () => {
  it('puts both sources of a case on one row, sorted by case', () => {
    const rows = recordRows([rec({ case: 'b' }), rec({ case: 'a', source: 'claude-eval', delta: 0.5 }), rec({ case: 'a' })])
    expect(rows.map((r) => r.case)).toEqual(['a', 'b'])
    expect(rows[0]!.pi).not.toBeNull()
    expect(rows[0]!.claude?.delta).toBe(0.5)
    expect(rows[1]!.claude).toBeNull()
  })

  it('tells "not run" from "no data" from a real score', () => {
    expect(scoreText(null)).toBe('chưa chạy')
    expect(scoreText(rec({ score: null }))).toBe('không đủ dữ liệu')
    expect(scoreText(rec({ score: 0.666 }))).toBe('67%')
  })

  it('shows the benefit of the skill with a sign', () => {
    expect(deltaText(rec({ delta: 1 }))).toBe('+100 điểm')
    expect(deltaText(rec({ delta: -0.25 }))).toBe('-25 điểm')
    expect(deltaText(rec({ delta: 0 }))).toBe('0 điểm')
    expect(deltaText(rec({ delta: null }))).toBe('—')
  })

  it('counts two arms per case run', () => {
    expect(claudeEvalExecutions(3, 2)).toBe(12)
  })

  it('writes the summary as markdown with quote and rewrite blocks', () => {
    const md = summaryToMarkdown({
      skill: 'file-finder',
      score: '82 · B',
      warnings: ['w1'],
      summary: {
        verdict: 'acceptable', headline: 'Dùng được', scoreExplanation: 'Điểm 82.',
        strengths: [{ text: 'Trigger đúng', evidence: ['3/3'] }], weaknesses: [], gaps: [],
        lowScoreAnalysis: [{ criterion: 'Hỏi lại', cause: 'Thiếu quy tắc', evidence: [], skillMdQuote: 'dòng 1\ndòng 2', suggestedRewrite: 'Hãy hỏi lại', confidence: 'low' }],
        sourceNotes: ['n1'],
      },
    })
    expect(md.startsWith('# file-finder\n')).toBe(true)
    expect(md).toContain('## Điểm mạnh\n\n- Trigger đúng\n  - _Dẫn chứng:_ 3/3')
    expect(md).toContain('## Điểm yếu\n\n_Không có._')
    expect(md).toContain('> dòng 1\n> dòng 2')
    expect(md).toContain('độ tin cậy: thấp')
    expect(md).toContain('- n1\n- w1')
    expect(md.endsWith('\n')).toBe(true)
  })
})
