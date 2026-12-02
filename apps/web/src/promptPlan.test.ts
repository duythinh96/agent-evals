import { describe, expect, it } from 'vitest'
import { promptsForCase } from './promptPlan.ts'

describe('promptsForCase', () => {
  const counts = { canonical: 1, paraphrase: 2, near_miss: 1, explicit: 1 }
  it('applies each case allowed categories', () => {
    expect(promptsForCase(counts, null, 'claude')).toBe(5)
    expect(promptsForCase(counts, ['canonical', 'paraphrase'], 'claude')).toBe(3)
    expect(promptsForCase(counts, ['irrelevant'], 'claude')).toBe(0)
  })
  it('seed mode keeps the original prompt and only adds explicit when allowed', () => {
    expect(promptsForCase(counts, null, 'seed')).toBe(2)
    expect(promptsForCase(counts, ['canonical'], 'seed')).toBe(1)
  })
})
