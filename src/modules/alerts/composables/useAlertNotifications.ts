import { isTauri } from '@tauri-apps/api/core'
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification'
import type { AlertEvent } from '@/types/alert'
import { i18n } from '@/i18n'
import { useSettingsStore } from '@/modules/settings/store'
import {
  buildNotifications,
  selectForNotification,
  type AlertNotification,
  type Translate,
} from '@/modules/alerts/utils/alertNotificationContent'

// Nome dell'icona installata dai pacchetti (deb/rpm/AppImage integrata):
// il server delle notifiche la cerca nel tema di icone.
const NOTIFICATION_ICON = 'nebula-dock'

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

const t: Translate = (key, named) => (named ? i18n.global.t(key, named) : i18n.global.t(key))

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(i18n.global.locale.value, { hour: '2-digit', minute: '2-digit' }).format(timestamp)
}

async function send(notifications: AlertNotification[]): Promise<void> {
  if (notifications.length === 0 || !isTauri()) return
  if (!(await ensurePermission())) return
  for (const { title, body } of notifications) {
    sendNotification({ title, body, icon: NOTIFICATION_ICON })
  }
}

// Una chiamata per ogni controllo del monitor: gli avvisi scattati insieme
// diventano una sola notifica, filtrati secondo le Preferenze.
export async function notifyAlerts(triggered: AlertEvent[], resolved: AlertEvent[]): Promise<void> {
  const { state } = useSettingsStore()
  const selected = selectForNotification(triggered, resolved, {
    enabled: state.notificationsEnabled,
    level: state.notificationLevel,
    notifyResolved: state.notifyResolved,
  })
  await send(buildNotifications(selected.triggered, selected.resolved, t, formatTime))
}

// Pulsante "Invia notifica di prova" nelle Preferenze.
export async function sendTestNotification(): Promise<void> {
  await send([{ title: t('notifications.testTitle'), body: t('notifications.testBody') }])
}
