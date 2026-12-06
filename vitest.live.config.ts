import { defineConfig } from 'vitest/config'

// Test gọi Docker, Pi, Claude, Codex thật. Tốn token và thời gian.
export default defineConfig({
  test: {
    include: ['apps/*/src/**/*.live.test.ts', 'packages/*/src/**/*.live.test.ts'],
    testTimeout: 15 * 60_000,
    hookTimeout: 15 * 60_000,
  },
})
