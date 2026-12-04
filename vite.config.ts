import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'

// Impostato dalla CLI Tauri quando si sviluppa su dispositivo remoto/mobile.
const host = process.env.TAURI_DEV_HOST

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueDevTools(),
    tailwindcss(),
  ],
  test: {
    environment: 'jsdom',
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Non nascondere gli errori di compilazione Rust stampati da `tauri dev`.
  clearScreen: false,
  // Variabili TAURI_ENV_* esposte al frontend (piattaforma, debug, ...).
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    outDir: 'dist',
    // Svuota dist/ a ogni build: `tauri build` incorpora l'intera cartella
    // (frontendDist), quindi bundle e asset vecchi finirebbero nel binario.
    emptyOutDir: true,
  },
  server: {
    // Porta fissa: tauri.conf.json (devUrl) e playwright.config.ts la usano.
    port: 5173,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 5174 } : undefined,
    watch: {
      // Il codice Rust lo ricompila `tauri dev`, non Vite.
      ignored: ['**/src-tauri/**'],
    },
  },
})
