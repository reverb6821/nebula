import { readonly, ref } from 'vue'
import { isTauri } from '@tauri-apps/api/core'
import { getVersion } from '@tauri-apps/api/app'

// Informazioni sul runtime desktop. Sostituiscono i globali Neutralino
// window.NL_OS e window.NL_APPVERSION.

export function isDesktop(): boolean {
  return isTauri()
}

// TAURI_ENV_PLATFORM e' impostata dalla CLI Tauri quando avvia Vite
// (`tauri dev` / `tauri build`): il binario e' compilato per una sola
// piattaforma, quindi il valore fisso a build time e' corretto.
// Fuori da Tauri e' undefined: si assume Linux, come prima.
export function isWindows(): boolean {
  return import.meta.env.TAURI_ENV_PLATFORM === 'windows'
}

const FALLBACK_VERSION = '0.0.1'
const version = ref(FALLBACK_VERSION)

if (isTauri()) {
  getVersion()
    .then((v) => {
      version.value = v
    })
    .catch(() => {
      // resta il fallback
    })
}

export const appVersion = readonly(version)
