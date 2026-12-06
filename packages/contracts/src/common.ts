import { z } from 'zod'

/** Tên skill/case: chữ thường, số, gạch ngang (khớp quy ước Agent Skills). */
export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Chỉ dùng a-z, 0-9 và dấu gạch ngang')

/** Chuỗi regex JavaScript hợp lệ. */
export const regexString = z.string().min(1).refine((s) => {
  try {
    new RegExp(s)
    return true
  } catch {
    return false
  }
}, 'Regex không hợp lệ')

export const agentCli = z.enum(['claude', 'codex'])
export type AgentCli = z.infer<typeof agentCli>
