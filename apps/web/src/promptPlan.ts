import { CATEGORIES } from './categories.ts'
import type { PromptCategory } from './types.ts'

/**
 * Số prompt một case sẽ chạy, cùng quy tắc với server (`effectiveCounts` + chế độ seed): loại ngoài
 * `allowedCategories` của case bị bỏ; seed chỉ có prompt gốc và (nếu chọn) biến thể explicit.
 */
export function promptsForCase(counts: Partial<Record<PromptCategory, number>>, allowed: PromptCategory[] | null, generator: 'claude' | 'codex' | 'seed'): number {
  const eff = (c: PromptCategory) => ((counts[c] ?? 0) > 0 && (!allowed || allowed.includes(c)) ? (counts[c] ?? 0) : 0)
  if (generator === 'seed') return 1 + (eff('explicit') ? 1 : 0)
  return CATEGORIES.reduce((a, c) => a + eff(c.id), 0)
}
