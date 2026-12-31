import { Agent } from 'node:https'
import { defineConfig, loadEnv } from 'vite'
import { publicPages } from './public-pages'

// While developing, /api goes to the address in API_URL (web/.env.local, never in git). Without it the website uses sample data.
export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, '.', 'API_URL').API_URL
  // Loaded only for a locked file. Left out here, or the page would reload at that moment while developing
  return { plugins: [publicPages()], optimizeDeps: { exclude: ['pdfjs-dist', '@noble/hashes'] }, server: api ? { proxy: { '/api': { target: api, changeOrigin: true, agent: new Agent({ keepAlive: true }) } } } : {} }
})
