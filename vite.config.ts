import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const ROOT = dirname(fileURLToPath(import.meta.url))

// package.json `signalk.appIcon`. The admin Webapps page loads it as
// /<package>/<appIcon>, which the server maps into public/, while the App
// Store check wants the declared path committed. So the one committed copy
// lives at the package root and each build copies it into public/.
const APP_ICON = 'assets/template-manager.svg'

function copyAppIcon(): Plugin {
  return {
    name: 'copy-app-icon',
    apply: 'build',
    closeBundle() {
      const to = resolve(ROOT, 'public', APP_ICON)
      mkdirSync(dirname(to), { recursive: true })
      copyFileSync(resolve(ROOT, APP_ICON), to)
    }
  }
}

// The server serves public/ at /signalk-resource-template-manager/, so a
// production build must carry that base path. In dev the app is served from /
// and /signalk is proxied to a Signal K server (SK_URL), so the same absolute
// /signalk/... URLs work unchanged.
const SK_URL = process.env.SK_URL || 'http://localhost:3000'

export default defineConfig(({ command }) => ({
  root: 'web',
  base: command === 'build' ? '/signalk-resource-template-manager/' : '/',
  plugins: [react(), copyAppIcon()],
  build: {
    outDir: '../public',
    emptyOutDir: true
  },
  server: {
    proxy: {
      '/signalk': { target: SK_URL, ws: true }
    }
  }
}))
