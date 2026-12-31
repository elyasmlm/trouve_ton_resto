import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const originOf = (url) => (/^https?:/.test(url || '') ? new URL(url).origin : '')

// Liste ce que la page a le droit de charger : un script injecté (dans un avis, un nom de resto...) serait bloqué.
// Ajoutée à la version publiée seulement : le serveur de développement a besoin de scripts en ligne.
function contentSecurityPolicy(env) {
  const api = originOf(env.VITE_API_URL)
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    `media-src 'self' https: ${api}`,
    `connect-src 'self' ${api}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].map((rule) => rule.trim()).join('; ')
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), contentSecurityPolicy(env)],
    test: { environment: 'jsdom', include: ['tests/**/*.test.jsx'], restoreMocks: true },
    server: {
      // accessible depuis le téléphone via l'IP du PC (même Wi-Fi)
      host: true,
      // les appels /api passent par Vite : pas de CORS, et ça marche aussi depuis le téléphone
      proxy: {
        '/api': env.VITE_PROXY_TARGET || 'http://localhost:3001',
        // photos envoyées par les utilisateurs
        '/uploads': env.VITE_PROXY_TARGET || 'http://localhost:3001',
      },
    },
  }
})
