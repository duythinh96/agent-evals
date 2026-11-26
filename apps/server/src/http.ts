import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ZodType } from 'zod'

export class HttpError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    message: string,
    public details?: unknown,
  ) {
    super(message)
  }
}

/** Parse body theo schema; sai thì 400 kèm danh sách lỗi. */
export function parseOr400<T>(schema: ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value)
  if (!r.success) throw new HttpError(400, 'Dữ liệu không hợp lệ', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })))
  return r.data
}
