// Valori della pagina Privacy & security da confermare a mano.
// null = segnaposto giallo ben visibile nella pagina (non inventare valori).

// Contatto per la segnalazione privata di vulnerabilita' (email o pagina).
export const SECURITY_CONTACT: string | null = null

// Data dell'ultimo aggiornamento del testo della pagina (es. '3 December 2026').
export const PRIVACY_LAST_UPDATED: string | null = null

// Cartella dati dell'app (identifier Tauri com.nebula.dock): preferenze del
// plugin-store (nebula.json) e dati del webview, compresa la lingua.
export const PREFERENCES_PATH = '~/.local/share/com.nebula.dock/'

export const LICENSE_NAME = 'MIT'

// Cartella dell'export manuale del log degli avvisi (scope fs in
// src-tauri/capabilities/default.json: $DOCUMENT/nebula-alerts).
export const ALERT_EXPORT_PATH = '~/Documents/nebula-alerts/'

// Repository pubblico del codice sorgente.
export const REPOSITORY_URL = 'https://github.com/reverb6821/nebula'
