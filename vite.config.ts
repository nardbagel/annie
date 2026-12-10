import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// The clubs don't send CORS headers and the key must not ship to the browser,
// so the dev server proxies each club and injects its auth header.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const key = env.CLUB_API_KEY
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api/northside': {
          target: 'https://club-a-production.up.railway.app',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/northside/, ''),
          headers: { Authorization: `Bearer ${key}` },
        },
        '/api/riverside': {
          target: 'https://club-b-production.up.railway.app',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/riverside/, ''),
          headers: { 'X-Api-Key': key },
        },
      },
    },
  }
})
