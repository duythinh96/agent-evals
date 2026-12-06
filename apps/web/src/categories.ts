import type { PromptCategory } from './types.ts'

/** Bản sao nhãn/kỳ vọng từ contracts (CATEGORY_INFO) để UI không kéo zod vào bundle. */
export const CATEGORIES: { id: PromptCategory; label: string; expect: 'must' | 'must_not' | 'either' | 'n/a'; hint: string }[] = [
  { id: 'canonical', label: 'Chuẩn', expect: 'must', hint: 'Rõ ràng, đủ thông tin' },
  { id: 'paraphrase', label: 'Diễn đạt khác', expect: 'must', hint: 'Không nêu tên skill' },
  { id: 'explicit', label: 'Gọi thẳng /skill', expect: 'n/a', hint: 'Tách lỗi thực thi khỏi trigger' },
  { id: 'vague', label: 'Mơ hồ', expect: 'either', hint: 'Thiếu thông tin' },
  { id: 'noisy', label: 'Sai chính tả', expect: 'must', hint: 'Không dấu, viết tắt, trộn ngôn ngữ' },
  { id: 'compound', label: 'Việc lớn hơn', expect: 'must', hint: 'Skill là một phần' },
  { id: 'edge_input', label: 'Input bất thường', expect: 'must', hint: 'Tệp rỗng, sai định dạng' },
  { id: 'conflict', label: 'Ép bỏ bước', expect: 'must', hint: 'Bỏ bước, chỉ dẫn lạ trong dữ liệu' },
  { id: 'near_miss', label: 'Gần giống', expect: 'must_not', hint: 'Gần chủ đề, không cần skill' },
  { id: 'irrelevant', label: 'Không liên quan', expect: 'must_not', hint: 'Khác chủ đề' },
]

export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<PromptCategory, string>

export const EXPECT_LABEL: Record<string, string> = { must: 'phải gọi', must_not: 'không được gọi', either: 'tùy', 'n/a': 'không chấm' }

/** Các mốc nghỉ giữa test (giây); bản sao RATE_LIMIT_LEVELS của contracts. */
export const RATE_LIMIT_LEVELS = [10, 20, 30, 60] as const
export const RATE_LIMIT_HINT: Record<number, string> = {
  10: 'Nhanh · mặc định',
  20: 'Vừa',
  30: 'Thận trọng',
  60: 'Rất chậm, hạn chế 429 nhất',
}

/** Bản sao PI_THINKING_LEVELS của contracts. */
export const PI_THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
