import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AlertEvent, SourceHealth } from '@/types/alert'

const tauri = vi.hoisted(() => ({
  isTauri: vi.fn<() => boolean>(),
  isPermissionGranted: vi.fn<() => Promise<boolean>>(),
  requestPermission: vi.fn<() => Promise<'granted' | 'denied' | 'default'>>(),
  sendNotification: vi.fn<(options: { title: string; body?: string; icon?: string }) => void>(),
  documentDir: vi.fn<() => Promise<string>>(),
  join: vi.fn<(...paths: string[]) => Promise<string>>(),
  mkdir: vi.fn<(path: string, options?: { recursive?: boolean }) => Promise<void>>(),
  writeTextFile: vi.fn<(path: string, data: string) => Promise<void>>(),
}))

vi.mock('@tauri-apps/api/core', () => ({ isTauri: tauri.isTauri }))
vi.mock('@tauri-apps/api/path', () => ({ documentDir: tauri.documentDir, join: tauri.join }))
vi.mock('@tauri-apps/plugin-fs', () => ({ mkdir: tauri.mkdir, writeTextFile: tauri.writeTextFile }))
vi.mock('@tauri-apps/plugin-notification', () => ({
  isPermissionGranted: tauri.isPermissionGranted,
  requestPermission: tauri.requestPermission,
  sendNotification: tauri.sendNotification,
}))

import { exportAlertLog } from '@/modules/alerts/composables/useAlertExport'

const event: AlertEvent = {
  id: 'resources.cpu-high:host',
  presetKey: 'resources.cpu-high',
  category: 'resources',
  resourceKey: 'host',
  severity: 'critical',
  state: 'triggered',
  observedValue: 95,
  threshold: 90,
  firstDetectedAt: 1_000,
  lastUpdatedAt: 1_000,
  acknowledgedAt: null,
  resolvedAt: null,
  transitions: [{ state: 'triggered', at: 1_000, observedValue: 95 }],
}

const sourceHealth: SourceHealth[] = [{
  source: 'resources',
  category: 'resources',
  status: 'degraded',
  message: 'CPU usage above threshold',
  updatedAt: 1_000,
}]

beforeEach(() => {
  vi.clearAllMocks()
  tauri.isTauri.mockReturnValue(false)
  tauri.join.mockImplementation(async (...paths: string[]) => paths.join('/'))
})

describe('notifyAlerts', () => {
  // Permesso memorizzato a livello di modulo: moduli nuovi per ogni test,
  // con un pinia attivo della stessa istanza caricata dal modulo.
  async function load(prefs: Partial<{ notificationsEnabled: boolean; notificationLevel: 'all' | 'critical'; notifyResolved: boolean }> = {}) {
    vi.resetModules()
    const { createPinia, setActivePinia } = await import('pinia')
    setActivePinia(createPinia())
    const { useSettingsStore } = await import('@/modules/settings/store')
    const settings = useSettingsStore()
    // Lo store carica le preferenze salvate in modo asincrono: si attende
    // la fine del caricamento prima di cambiarle.
    await new Promise((resolve) => setTimeout(resolve, 0))
    for (const [key, value] of Object.entries(prefs)) settings.set(key as keyof typeof prefs, value as never)
    return await import('@/modules/alerts/composables/useAlertNotifications')
  }

  const resolvedEvent: AlertEvent = { ...event, state: 'resolved', resolvedAt: 2_000 }

  it('does not call the native API in browser tests', async () => {
    const { notifyAlerts } = await load()
    await notifyAlerts([event], [])
    expect(tauri.isPermissionGranted).not.toHaveBeenCalled()
    expect(tauri.sendNotification).not.toHaveBeenCalled()
  })

  it('sends a readable, translated notification with the app icon', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockResolvedValue(true)
    const { notifyAlerts } = await load()

    await notifyAlerts([event], [])

    expect(tauri.requestPermission).not.toHaveBeenCalled()
    expect(tauri.sendNotification).toHaveBeenCalledTimes(1)
    const [options] = tauri.sendNotification.mock.calls[0]!
    expect(options.title).toBe('CPU usage has remained above 90%')
    expect(options.body).toMatch(/^Critical · Resources · \d{1,2}[:.]\d{2}/)
    expect(options).toMatchObject({ icon: 'nebula-dock' })
  })

  it('sends nothing when nothing triggered or when notifications are off', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockResolvedValue(true)
    const { notifyAlerts } = await load({ notificationsEnabled: false })

    await notifyAlerts([event], [resolvedEvent])
    await notifyAlerts([], [])

    expect(tauri.sendNotification).not.toHaveBeenCalled()
    expect(tauri.isPermissionGranted).not.toHaveBeenCalled()
  })

  it('notifies resolved alerts only when enabled in the preferences', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockResolvedValue(true)
    const off = await load()
    await off.notifyAlerts([], [resolvedEvent])
    expect(tauri.sendNotification).not.toHaveBeenCalled()

    const on = await load({ notifyResolved: true })
    await on.notifyAlerts([], [resolvedEvent])
    expect(tauri.sendNotification).toHaveBeenCalledTimes(1)
    expect(tauri.sendNotification.mock.calls[0]![0].title).toBe('Resolved: CPU usage has remained above 90%')
  })

  it('asks for permission once and skips the notification when denied', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockResolvedValue(false)
    tauri.requestPermission.mockResolvedValue('denied')
    const { notifyAlerts } = await load()

    await notifyAlerts([event], [])
    await notifyAlerts([event], [])

    expect(tauri.requestPermission).toHaveBeenCalledTimes(1)
    expect(tauri.sendNotification).not.toHaveBeenCalled()
  })

  it('surfaces permission failures', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockRejectedValue(new Error('permission denied'))
    const { notifyAlerts } = await load()

    await expect(notifyAlerts([event], [])).rejects.toThrow('permission denied')
  })

  it('sends a test notification regardless of the alert preferences', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockResolvedValue(true)
    const { sendTestNotification } = await load({ notificationsEnabled: false })

    await sendTestNotification()

    expect(tauri.sendNotification).toHaveBeenCalledWith({
      title: 'Nebula notifications work',
      body: 'Alerts will appear like this.',
      icon: 'nebula-dock',
    })
  })
})

describe('exportAlertLog', () => {
  it('does not call the native API in browser tests and resolves without writing', async () => {
    await expect(exportAlertLog([event], sourceHealth)).resolves.toBeUndefined()
    expect(tauri.writeTextFile).not.toHaveBeenCalled()
  })

  it('writes a JSON export into Documents/nebula-alerts when running in Tauri', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.documentDir.mockResolvedValue('/home/test/Documents')
    tauri.mkdir.mockResolvedValue(undefined)
    tauri.writeTextFile.mockResolvedValue(undefined)

    await expect(exportAlertLog([event], sourceHealth)).resolves.toBeUndefined()
    expect(tauri.mkdir).toHaveBeenCalledWith('/home/test/Documents/nebula-alerts', { recursive: true })
    expect(tauri.writeTextFile).toHaveBeenCalledTimes(1)
    const [path, payload] = tauri.writeTextFile.mock.calls[0]!
    expect(path).toMatch(/^\/home\/test\/Documents\/nebula-alerts\/nebula-alert-log-\d+\.json$/)
    expect(payload).toContain('"version": 1')
  })
})
