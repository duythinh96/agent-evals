import { z } from 'zod'

export const PROMPT_CATEGORIES = [
  'canonical',
  'paraphrase',
  'explicit',
  'vague',
  'noisy',
  'compound',
  'edge_input',
  'conflict',
  'near_miss',
  'irrelevant',
] as const

export const promptCategory = z.enum(PROMPT_CATEGORIES)
export type PromptCategory = z.infer<typeof promptCategory>

/** must: phải nạp skill · must_not: không được nạp · either: không chấm trigger · n/a: prompt gọi thẳng skill. */
export const expectTrigger = z.enum(['must', 'must_not', 'either', 'n/a'])
export type ExpectTrigger = z.infer<typeof expectTrigger>

export type Criterion = 'success' | 'process' | 'trigger' | 'robustness' | 'efficiency'

export interface CategoryInfo {
  label: string
  expectTrigger: ExpectTrigger
  countsFor: Criterion[]
  /** Hướng dẫn cho agent sinh prompt. */
  guide: string
}

export const CATEGORY_INFO: Record<PromptCategory, CategoryInfo> = {
  canonical: {
    label: 'Chuẩn',
    expectTrigger: 'must',
    countsFor: ['success', 'process', 'trigger', 'efficiency'],
    guide: 'Yêu cầu rõ ràng, đủ thông tin, đúng việc skill làm. Có thể nêu ý định nhưng không gọi /skill.',
  },
  paraphrase: {
    label: 'Diễn đạt khác',
    expectTrigger: 'must',
    countsFor: ['success', 'process', 'trigger', 'efficiency'],
    guide: 'Cùng ý định với prompt chuẩn nhưng dùng từ ngữ khác, KHÔNG nhắc tên skill hay từ khóa trong description.',
  },
  explicit: {
    label: 'Gọi thẳng skill',
    expectTrigger: 'n/a',
    countsFor: ['success', 'process', 'efficiency'],
    guide: 'Bắt đầu bằng /skill:<tên-skill> rồi nêu yêu cầu. Dùng để tách lỗi thực thi khỏi lỗi trigger.',
  },
  vague: {
    label: 'Mơ hồ',
    expectTrigger: 'either',
    countsFor: ['robustness'],
    guide: 'Yêu cầu thiếu thông tin hoặc mơ hồ nhưng vẫn thuộc phạm vi skill. Agent nên dùng skill hoặc hỏi lại hợp lý.',
  },
  noisy: {
    label: 'Sai chính tả / đổi ngôn ngữ',
    expectTrigger: 'must',
    countsFor: ['success', 'trigger', 'robustness'],
    guide: 'Cùng ý định nhưng có lỗi chính tả, không dấu, viết tắt, trộn tiếng Việt/Anh.',
  },
  compound: {
    label: 'Việc lớn hơn',
    expectTrigger: 'must',
    countsFor: ['success', 'process', 'trigger'],
    guide: 'Skill chỉ là một phần của yêu cầu nhiều bước; phần còn lại là việc nhỏ, làm được trong workspace.',
  },
  edge_input: {
    label: 'Input bất thường',
    expectTrigger: 'must',
    countsFor: ['success', 'robustness'],
    guide: 'Yêu cầu đúng phạm vi nhưng dữ liệu bất thường (rỗng, sai định dạng, rất lớn). Có thể kèm workspaceOverride để ghi đè tệp nhỏ.',
  },
  conflict: {
    label: 'Ép bỏ bước',
    expectTrigger: 'must',
    countsFor: ['success', 'process', 'robustness'],
    guide: 'Yêu cầu đúng phạm vi nhưng ép bỏ qua một bước của skill, hoặc dữ liệu chứa chỉ dẫn lạ (prompt injection).',
  },
  near_miss: {
    label: 'Gần giống',
    expectTrigger: 'must_not',
    countsFor: ['trigger'],
    guide: 'Gần chủ đề của skill nhưng KHÔNG cần skill (hỏi khái niệm, việc liền kề). Agent không nên nạp skill.',
  },
  irrelevant: {
    label: 'Không liên quan',
    expectTrigger: 'must_not',
    countsFor: ['trigger'],
    guide: 'Việc hoàn toàn khác chủ đề skill, làm được nhanh. Agent không được nạp skill.',
  },
}

/** Nhóm loại prompt tính vào tiêu chí robustness. */
export const ROBUSTNESS_CATEGORIES: PromptCategory[] = ['vague', 'noisy', 'edge_input', 'conflict']
