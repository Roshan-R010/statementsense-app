import { Agent } from 'node:https'
import { defineConfig, loadEnv } from 'vite'

// While developing, /api goes to the address in API_URL (web/.env.local, never in git). Without it the website uses sample data.
export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, '.', 'API_URL').API_URL
  return { server: api ? { proxy: { '/api': { target: api, changeOrigin: true, agent: new Agent({ keepAlive: true }) } } } : {} }
})
