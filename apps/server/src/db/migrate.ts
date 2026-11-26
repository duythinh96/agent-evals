import type { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS } from './migrations.ts'

export function migrate(db: DatabaseSync, migrations: string[] = MIGRATIONS): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  let version = row.user_version
  for (let i = version; i < migrations.length; i++) {
    db.exec('BEGIN')
    try {
      db.exec(migrations[i]!)
      db.exec(`PRAGMA user_version = ${i + 1}`)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw new Error(`Migration ${i + 1} lỗi: ${(e as Error).message}`)
    }
    version = i + 1
  }
  return version
}
