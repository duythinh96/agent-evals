import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiPort = process.env.AGENT_EVALS_PORT ?? '4317'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5317,
    proxy: { '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false } },
  },
})
