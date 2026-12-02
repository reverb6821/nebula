import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AlertEvent, SourceHealth } from '@/types/alert'

const tauri = vi.hoisted(() => ({
  isTauri: vi.fn<() => boolean>(),
  isPermissionGranted: vi.fn<() => Promise<boolean>>(),
  requestPermission: vi.fn<() => Promise<'granted' | 'denied' | 'default'>>(),
  sendNotification: vi.fn<(options: { title: string; body?: string }) => void>(),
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

describe('notifyTriggeredAlert', () => {
  // Il permesso e' memorizzato a livello di modulo: modulo nuovo per ogni test.
  async function loadNotify() {
    vi.resetModules()
    return (await import('@/modules/alerts/composables/useAlertNotifications')).notifyTriggeredAlert
  }

  it('does not call the native API in browser tests', async () => {
    const notifyTriggeredAlert = await loadNotify()
    await notifyTriggeredAlert(event)
    expect(tauri.isPermissionGranted).not.toHaveBeenCalled()
    expect(tauri.sendNotification).not.toHaveBeenCalled()
  })

  it('sends a native notification when permission is granted', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockResolvedValue(true)
    const notifyTriggeredAlert = await loadNotify()

    await notifyTriggeredAlert(event)

    expect(tauri.requestPermission).not.toHaveBeenCalled()
    expect(tauri.sendNotification).toHaveBeenCalledWith({
      title: 'CRITICAL alert: resources.cpu-high',
      body: 'resources host triggered at 1000',
    })
  })

  it('asks for permission once and skips the notification when denied', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockResolvedValue(false)
    tauri.requestPermission.mockResolvedValue('denied')
    const notifyTriggeredAlert = await loadNotify()

    await notifyTriggeredAlert(event)
    await notifyTriggeredAlert(event)

    expect(tauri.requestPermission).toHaveBeenCalledTimes(1)
    expect(tauri.sendNotification).not.toHaveBeenCalled()
  })

  it('surfaces permission failures', async () => {
    tauri.isTauri.mockReturnValue(true)
    tauri.isPermissionGranted.mockRejectedValue(new Error('permission denied'))
    const notifyTriggeredAlert = await loadNotify()

    await expect(notifyTriggeredAlert(event)).rejects.toThrow('permission denied')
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
