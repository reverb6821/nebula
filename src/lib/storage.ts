import { isTauri } from '@tauri-apps/api/core'
import { LazyStore } from '@tauri-apps/plugin-store'

// Persistenza chiave/valore per le preferenze dell'app.
//
// In Tauri: @tauri-apps/plugin-store, file JSON nella cartella dati
// dell'app (es. ~/.local/share/com.nebula.dock/nebula.json), non nel
// profilo del webview. Fuori da Tauri (dev in browser, E2E): localStorage.
//
// Stessa semantica del vecchio Neutralino.storage: valori stringa e
// getData() rifiuta la Promise se la chiave non esiste, cosi' i
// try/catch "prima esecuzione" degli store restano validi.

const STORE_FILE = 'nebula.json'

let nativeStore: LazyStore | null = null

function getNativeStore(): LazyStore {
  // autoSave: scrive su disco 100ms dopo l'ultima modifica.
  nativeStore ??= new LazyStore(STORE_FILE, { autoSave: 100 })
  return nativeStore
}

export class StorageKeyNotFoundError extends Error {
  constructor(key: string) {
    super(`Storage key not found: ${key}`)
    this.name = 'StorageKeyNotFoundError'
  }
}

async function getData(key: string): Promise<string> {
  const value = isTauri()
    ? await getNativeStore().get<string>(key)
    : (localStorage.getItem(key) ?? undefined)
  if (value === undefined || value === null) throw new StorageKeyNotFoundError(key)
  return value
}

async function setData(key: string, value: string): Promise<void> {
  if (isTauri()) {
    await getNativeStore().set(key, value)
    return
  }
  localStorage.setItem(key, value)
}

export const storage = { getData, setData }
