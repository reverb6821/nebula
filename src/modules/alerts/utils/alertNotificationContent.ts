import type { AlertEvent } from '@/types/alert'
import { ALERT_PRESETS } from '@/modules/alerts/utils/alertPresets'

// Contenuto delle notifiche desktop: filtro per preferenze, testo tradotto
// e raggruppamento degli avvisi scattati nello stesso controllo.
// Funzioni pure: la traduzione arriva come parametro (vue-i18n `t`).

export type Translate = (key: string, named?: Record<string, unknown>) => string

export interface NotificationPreferences {
  enabled: boolean
  level: 'all' | 'critical'
  notifyResolved: boolean
}

export interface AlertNotification {
  title: string
  body: string
}

// Quante righe elencare in una notifica raggruppata prima di "e altri N".
export const GROUP_PREVIEW_LIMIT = 3

export function passesLevel(event: AlertEvent, level: NotificationPreferences['level']): boolean {
  if (level === 'critical') return event.severity === 'critical'
  return event.severity === 'critical' || event.severity === 'warning'
}

export function selectForNotification(
  triggered: AlertEvent[],
  resolved: AlertEvent[],
  prefs: NotificationPreferences,
): { triggered: AlertEvent[]; resolved: AlertEvent[] } {
  if (!prefs.enabled) return { triggered: [], resolved: [] }
  return {
    triggered: triggered.filter((event) => passesLevel(event, prefs.level)),
    resolved: prefs.notifyResolved ? resolved.filter((event) => passesLevel(event, prefs.level)) : [],
  }
}

export function alertMessage(event: AlertEvent, t: Translate): string {
  const preset = ALERT_PRESETS.find((item) => item.key === event.presetKey)
  return preset ? t(`alerts.messages.${preset.messageKey}`) : t('alerts.unknownAlert')
}

// Risorsa leggibile: unit con .service, CPU/GPU in maiuscolo, mount point
// per lo spazio disco; per le metriche di sistema la categoria tradotta.
export function resourceLabel(event: AlertEvent, t: Translate): string {
  switch (event.category) {
    case 'services': return `${event.resourceKey}.service`
    case 'temperatures': return event.resourceKey.toUpperCase()
    case 'storage':
    case 'processes': return event.resourceKey
    default: return t(`alerts.category.${event.category}`)
  }
}

function severityLabel(event: AlertEvent, t: Translate): string {
  if (event.severity === 'critical') return t('alerts.severityCritical')
  if (event.severity === 'warning') return t('alerts.severityWarning')
  return t('alerts.severityInfo')
}

function listLines(events: AlertEvent[], t: Translate): string {
  const lines = events
    .slice(0, GROUP_PREVIEW_LIMIT)
    .map((event) => `${alertMessage(event, t)} · ${resourceLabel(event, t)}`)
  const rest = events.length - GROUP_PREVIEW_LIMIT
  if (rest > 0) lines.push(t('notifications.andMore', { n: rest }))
  return lines.join('\n')
}

export function buildNotifications(
  triggered: AlertEvent[],
  resolved: AlertEvent[],
  t: Translate,
  formatTime: (timestamp: number) => string,
): AlertNotification[] {
  const out: AlertNotification[] = []

  const [first] = triggered
  if (triggered.length === 1 && first) {
    out.push({
      title: alertMessage(first, t),
      body: t('notifications.triggeredBody', {
        severity: severityLabel(first, t),
        resource: resourceLabel(first, t),
        time: formatTime(first.lastUpdatedAt),
      }),
    })
  } else if (triggered.length > 1) {
    out.push({ title: t('notifications.groupTitle', { n: triggered.length }), body: listLines(triggered, t) })
  }

  const [firstResolved] = resolved
  if (resolved.length === 1 && firstResolved) {
    out.push({
      title: t('notifications.resolvedTitle', { message: alertMessage(firstResolved, t) }),
      body: t('notifications.resolvedBody', {
        resource: resourceLabel(firstResolved, t),
        time: formatTime(firstResolved.resolvedAt ?? firstResolved.lastUpdatedAt),
      }),
    })
  } else if (resolved.length > 1) {
    out.push({ title: t('notifications.resolvedGroupTitle', { n: resolved.length }), body: listLines(resolved, t) })
  }

  return out
}
