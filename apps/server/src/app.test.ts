import { describe, expect, it } from 'vitest'
import { createApp } from './app.ts'
import { createTestContext } from './testing.ts'

describe('health', () => {
  it('reports server and db ok', async () => {
    const app = createApp(createTestContext())
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, db: true })
  })
})
