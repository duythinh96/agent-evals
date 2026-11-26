import type { Db } from './db/open.ts'
import type { AppPaths } from './paths.ts'

/** Phụ thuộc dùng chung cho route và service; test tạo bản riêng với thư mục tạm. */
export interface AppContext {
  paths: AppPaths
  db: Db
}
