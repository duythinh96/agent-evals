import { describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { migrate } from './migrate.ts'

describe('migrate', () => {
  it('runs pending migrations once and records user_version', () => {
    const db = new DatabaseSync(':memory:')
    const list = ['CREATE TABLE a (x INTEGER)', 'CREATE TABLE b (y INTEGER)']
    expect(migrate(db, list)).toBe(2)
    expect(migrate(db, list)).toBe(2)
    expect(migrate(db, [...list, 'ALTER TABLE a ADD COLUMN z TEXT'])).toBe(3)
  })

  it('rolls back a failing migration', () => {
    const db = new DatabaseSync(':memory:')
    expect(() => migrate(db, ['CREATE TABLE a (x)', 'NOT SQL'])).toThrow(/Migration 2/)
    const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
    expect(row.user_version).toBe(1)
  })
})
