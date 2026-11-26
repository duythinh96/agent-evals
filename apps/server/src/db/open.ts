import { DatabaseSync } from 'node:sqlite'
import { migrate } from './migrate.ts'

export type Db = DatabaseSync

/** Mở SQLite (file hoặc ':memory:') và chạy migration. */
export function openDb(file: string): Db {
  const db = new DatabaseSync(file)
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')
  migrate(db)
  return db
}

/** Chạy fn trong transaction; lỗi thì rollback rồi ném tiếp. */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
