import { defineConfig } from 'vitest/config'

// Test mặc định: không mạng, không Docker, không LLM. Test live chạy bằng `npm run test:live`.
export default defineConfig({
  test: {
    include: ['apps/*/src/**/*.test.ts', 'packages/*/src/**/*.test.ts'],
    exclude: ['**/*.live.test.ts', '**/node_modules/**'],
  },
})
