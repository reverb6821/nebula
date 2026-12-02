import { isTauri } from '@tauri-apps/api/core'
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification'
import type { AlertEvent } from '@/types/alert'

// Il permesso si chiede una sola volta per sessione. Su Linux e' sempre
// concesso; su macOS/Windows puo' mostrare il prompt del sistema.
let permission: Promise<boolean> | null = null

function ensurePermission(): Promise<boolean> {
  permission ??= (async () => {
    if (await isPermissionGranted()) return true
    return (await requestPermission()) === 'granted'
  })().catch((error: unknown) => {
    // Non memorizzare un errore: il prossimo alert ritenta.
    permission = null
    throw error
  })
  return permission
}

export async function notifyTriggeredAlert(event: AlertEvent): Promise<void> {
  if (!isTauri()) return
  if (!(await ensurePermission())) return

  const title = `${event.severity.toUpperCase()} alert: ${event.presetKey}`
  const detail = `${event.category} ${event.resourceKey} triggered at ${event.lastUpdatedAt}`

  sendNotification({ title, body: detail })
}
