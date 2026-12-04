import { describe, expect, it } from 'vitest'
import type { AlertEvent } from '@/types/alert'
import {
  buildNotifications,
  GROUP_PREVIEW_LIMIT,
  resourceLabel,
  selectForNotification,
  type NotificationPreferences,
  type Translate,
} from '@/modules/alerts/utils/alertNotificationContent'

// Traduzione finta: chiave + parametri, cosi' i test non dipendono dai testi.
const t: Translate = (key, named) => (named ? `${key}${JSON.stringify(named)}` : key)
const time = (ts: number) => `T${ts}`

function makeEvent(over: Partial<AlertEvent> = {}): AlertEvent {
  return {
    id: 'services.daemon-failed:cups',
    presetKey: 'services.daemon-failed',
    category: 'services',
    resourceKey: 'cups',
    severity: 'critical',
    state: 'triggered',
    observedValue: 1,
    threshold: 1,
    firstDetectedAt: 1_000,
    lastUpdatedAt: 1_000,
    acknowledgedAt: null,
    resolvedAt: null,
    transitions: [],
    ...over,
  }
}

const prefs: NotificationPreferences = { enabled: true, level: 'all', notifyResolved: false }

describe('selectForNotification', () => {
  const critical = makeEvent()
  const warning = makeEvent({ id: 'w', severity: 'warning' })
  const info = makeEvent({ id: 'i', severity: 'info' })

  it('keeps critical and warning, never info, at level all', () => {
    expect(selectForNotification([critical, warning, info], [], prefs).triggered).toEqual([critical, warning])
  })

  it('keeps only critical at level critical', () => {
    expect(selectForNotification([critical, warning], [], { ...prefs, level: 'critical' }).triggered).toEqual([critical])
  })

  it('drops everything when disabled', () => {
    expect(selectForNotification([critical], [critical], { ...prefs, enabled: false, notifyResolved: true }))
      .toEqual({ triggered: [], resolved: [] })
  })

  it('includes resolved alerts only when asked', () => {
    expect(selectForNotification([], [critical], prefs).resolved).toEqual([])
    expect(selectForNotification([], [critical], { ...prefs, notifyResolved: true }).resolved).toEqual([critical])
  })
})

describe('resourceLabel', () => {
  it.each([
    [{ category: 'services', resourceKey: 'cups' }, 'cups.service'],
    [{ category: 'temperatures', resourceKey: 'cpu' }, 'CPU'],
    [{ category: 'storage', resourceKey: '/home' }, '/home'],
    [{ category: 'resources', resourceKey: 'host' }, 'alerts.category.resources'],
  ] as const)('%o -> %s', (over, expected) => {
    expect(resourceLabel(makeEvent(over), t)).toBe(expected)
  })
})

describe('buildNotifications', () => {
  it('builds one translated notification for a single alert', () => {
    expect(buildNotifications([makeEvent()], [], t, time)).toEqual([{
      title: 'alerts.messages.daemonFailed',
      body: 'notifications.triggeredBody{"severity":"alerts.severityCritical","resource":"cups.service","time":"T1000"}',
    }])
  })

  it('groups several alerts into one notification and lists the first ones', () => {
    const events = Array.from({ length: GROUP_PREVIEW_LIMIT + 2 }, (_, i) => makeEvent({ id: `e${i}`, resourceKey: `unit${i}` }))
    const [notification, ...rest] = buildNotifications(events, [], t, time)

    expect(rest).toHaveLength(0)
    expect(notification!.title).toBe('notifications.groupTitle{"n":5}')
    const lines = notification!.body.split('\n')
    expect(lines).toHaveLength(GROUP_PREVIEW_LIMIT + 1)
    expect(lines[0]).toBe('alerts.messages.daemonFailed · unit0.service')
    expect(lines.at(-1)).toBe('notifications.andMore{"n":2}')
  })

  it('adds a separate notification for resolved alerts', () => {
    const resolved = makeEvent({ state: 'resolved', resolvedAt: 5_000 })
    const out = buildNotifications([makeEvent({ id: 'x' })], [resolved], t, time)

    expect(out).toHaveLength(2)
    expect(out[1]).toEqual({
      title: 'notifications.resolvedTitle{"message":"alerts.messages.daemonFailed"}',
      body: 'notifications.resolvedBody{"resource":"cups.service","time":"T5000"}',
    })
  })

  it('returns nothing when there is nothing to notify', () => {
    expect(buildNotifications([], [], t, time)).toEqual([])
  })
})
