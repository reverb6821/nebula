/// <reference types="vite/client" />

interface ImportMetaEnv {
  // Impostata dalla CLI Tauri: 'linux' | 'windows' | 'darwin' | 'android' | 'ios'
  readonly TAURI_ENV_PLATFORM?: string
}
