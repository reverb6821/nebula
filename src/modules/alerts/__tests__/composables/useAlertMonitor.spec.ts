import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAlertsStore } from '@/modules/alerts/store'
import { useAlertMonitor, useAlertMonitorBackground } from '@/modules/alerts/composables/useAlertMonitor'
import { useSettingsStore } from '@/modules/settings/store'
import type { AlertEvent } from '@/types/alert'
import type { Daemon } from '@/types/daemon'
import type { Process } from '@/types/process'
import type { FsEntry, ResourcesSnapshot, SensorsSnapshot } from '@/types/resources'

const mocks = vi.hoisted(() => ({
  collectResourcesNow: vi.fn<() => Promise<ResourcesSnapshot | null>>(),
  collectSensorsNow: vi.fn<() => Promise<SensorsSnapshot>>(),
  collectProcessesNow: vi.fn<() => Promise<Process[]>>(),
  collectDaemonsNow: vi.fn<() => Promise<Daemon[]>>(),
  syncDaemons: vi.fn<(list: Daemon[]) => void>(),
  listFilesystems: vi.fn<() => Promise<FsEntry[]>>(),
  notifyAlerts: vi.fn<(triggered: AlertEvent[], resolved: AlertEvent[]) => Promise<void>>(),
}))

const collectResourcesNow = mocks.collectResourcesNow
const collectSensorsNow = mocks.collectSensorsNow
const collectProcessesNow = mocks.collectProcessesNow
const collectDaemonsNow = mocks.collectDaemonsNow
const listFilesystems = mocks.listFilesystems
const notifyAlerts = mocks.notifyAlerts

// Chiamate in cui e' scattato almeno un avviso (una per controllo).
function triggeredCalls() {
  return notifyAlerts.mock.calls.filter(([triggered]) => triggered.length > 0)
}


vi.mock('@/modules/dashboard/store', () => ({ useResourcesStore: () => ({ collectResourcesNow: mocks.collectResourcesNow, collectSensorsNow: mocks.collectSensorsNow }) }))
vi.mock('@/modules/process/store', () => ({ useProcessesStore: () => ({ collectNow: mocks.collectProcessesNow }) }))
vi.mock('@/modules/daemons/store', () => ({ useDaemonsStore: () => ({ collectNow: mocks.collectDaemonsNow, syncDaemons: mocks.syncDaemons }) }))
vi.mock('@/modules/dashboard/composables/useFileSystemApi', () => ({ listFilesystems: mocks.listFilesystems }))
vi.mock('@/modules/alerts/composables/useAlertNotifications', () => ({ notifyAlerts: mocks.notifyAlerts }))

const resources: ResourcesSnapshot = {
  cpuOverallPercent: 95, cpuCores: [], memTotalBytes: 100, memUsedBytes: 50,
  memUsedPercent: 50, memCacheBytes: 0, swapTotalBytes: 100, swapUsedBytes: 0,
  swapUsedPercent: 0, netRxRate: 0, netTxRate: 0, netRxTotal: 0, netTxTotal: 0,
  diskReadRate: 0, diskWriteRate: 0, diskReadTotal: 0, diskWriteTotal: 0,
}
const sensors: SensorsSnapshot = { cpuTempC: 40, gpuTempC: null, cpuPowerW: null, gpuPowerW: null }
const process: Process = {
  pid: 1, ppid: 0, user: 'root', pri: 20, ni: 0, status: 'R', cpuPercent: 0,
  memPercent: 0, virtBytes: 0, resBytes: 0, shrBytes: 0, cpuTime: '0:00', name: 'init', cmd: 'init',
}
const daemon: Daemon = { name: 'systemd', description: 'systemd', status: 'active', enabled: 'enabled' }

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  vi.setSystemTime(1_000)
  vi.clearAllMocks()
  collectResourcesNow.mockResolvedValue(resources)
  collectSensorsNow.mockResolvedValue(sensors)
  collectProcessesNow.mockResolvedValue([process])
  collectDaemonsNow.mockResolvedValue([daemon])
  listFilesystems.mockResolvedValue([])
})

describe('useAlertMonitor', () => {
  it('continues evaluating other categories when one collector fails', async () => {
    collectSensorsNow.mockRejectedValue(new Error('sensor unavailable'))
    const monitor = useAlertMonitor()
    await monitor.pollNow()

    const alertsStore = useAlertsStore()
    expect(alertsStore.sourceHealth).toContainEqual(expect.objectContaining({ source: 'sensors', status: 'degraded' }))
    expect(alertsStore.events).toEqual(expect.any(Array))
    expect(alertsStore.sourceHealth.find((source) => source.source === 'resources')?.status).toBe('healthy')
  })

  it('starts idempotently and repeated triggered samples update one event', async () => {
    const monitor = useAlertMonitor()
    monitor.start()
    monitor.start()
    await vi.advanceTimersByTimeAsync(0)
    vi.setSystemTime(31_000)
    await monitor.pollNow()
    vi.setSystemTime(32_000)
    await monitor.pollNow()

    const alertsStore = useAlertsStore()
    expect(monitor.isRunning.value).toBe(true)
    expect(alertsStore.events.filter((event) => event.presetKey === 'resources.cpu-high')).toHaveLength(1)
    expect(alertsStore.events.find((event) => event.presetKey === 'resources.cpu-high')?.observedValue).toBe(95)
  })

  it('notifies once when an event becomes triggered', async () => {
    const monitor = useAlertMonitor()
    await monitor.pollNow()
    vi.setSystemTime(31_000)
    await monitor.pollNow()

    expect(triggeredCalls()).toHaveLength(1)
    expect(triggeredCalls()[0]![0].map((event) => event.presetKey)).toEqual(['resources.cpu-high'])
  })

  it('groups the alerts triggered in the same check into one call', async () => {
    collectResourcesNow.mockResolvedValue({ ...resources, memUsedPercent: 95 })
    const monitor = useAlertMonitor()
    await monitor.pollNow()
    vi.setSystemTime(31_000)
    await monitor.pollNow()

    expect(triggeredCalls()).toHaveLength(1)
    expect(triggeredCalls()[0]![0].map((event) => event.presetKey).sort()).toEqual(['resources.cpu-high', 'resources.memory-high'])
  })

  it('passes resolved alerts once the value goes back to normal', async () => {
    const monitor = useAlertMonitor()
    await monitor.pollNow()
    vi.setSystemTime(31_000)
    await monitor.pollNow()
    collectResourcesNow.mockResolvedValue({ ...resources, cpuOverallPercent: 10 })
    vi.setSystemTime(36_000)
    await monitor.pollNow()

    const resolvedCalls = notifyAlerts.mock.calls.filter(([, resolved]) => resolved.length > 0)
    expect(resolvedCalls).toHaveLength(1)
    expect(resolvedCalls[0]![1][0]!.state).toBe('resolved')
  })

  it('preserves an active alert across monitor remounts without notifying again', async () => {
    const firstMonitor = useAlertMonitor()
    await firstMonitor.pollNow()
    vi.setSystemTime(31_000)
    await firstMonitor.pollNow()

    firstMonitor.stop()
    const remountedMonitor = useAlertMonitor()
    vi.setSystemTime(32_000)
    await remountedMonitor.pollNow()
    vi.setSystemTime(62_000)
    await remountedMonitor.pollNow()

    const alertsStore = useAlertsStore()
    expect(alertsStore.events.find((event) => event.presetKey === 'resources.cpu-high')?.state).toBe('triggered')
    expect(triggeredCalls()).toHaveLength(1)
  })

  it('stops the interval and ignores an in-flight poll result', async () => {
    let resolveResources!: (snapshot: ResourcesSnapshot) => void
    collectResourcesNow.mockReturnValue(new Promise((resolve) => { resolveResources = resolve }))
    const monitor = useAlertMonitor()
    const poll = monitor.pollNow()
    monitor.stop()
    resolveResources(resources)
    await poll

    expect(monitor.isRunning.value).toBe(false)
    expect(useAlertsStore().sourceHealth).toEqual([])
  })

  it('does not report the unimplemented network source as degraded', async () => {
    const monitor = useAlertMonitor()
    await monitor.pollNow()

    const alertsStore = useAlertsStore()
    expect(alertsStore.sourceHealth.some((source) => source.source === 'network')).toBe(false)
    expect(alertsStore.degradedSources).toEqual([])
  })

  it('syncs the collected service list into the daemons store', async () => {
    const monitor = useAlertMonitor()
    await monitor.pollNow()

    expect(mocks.syncDaemons).toHaveBeenCalledWith([daemon])
  })

  it('does not sync services when the collector fails', async () => {
    collectDaemonsNow.mockRejectedValue(new Error('systemctl unavailable'))
    const monitor = useAlertMonitor()
    await monitor.pollNow()

    expect(mocks.syncDaemons).not.toHaveBeenCalled()
  })

  it('reads file systems and services at most every 30 s on periodic checks', async () => {
    const monitor = useAlertMonitor()
    monitor.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(listFilesystems).toHaveBeenCalledTimes(1)
    expect(collectDaemonsNow).toHaveBeenCalledTimes(1)
    expect(mocks.syncDaemons).toHaveBeenCalledTimes(1)

    // Controlli a 5 s: risorse e processi a ogni giro, il resto in cache.
    await vi.advanceTimersByTimeAsync(25_000)
    expect(collectResourcesNow).toHaveBeenCalledTimes(6)
    expect(collectProcessesNow).toHaveBeenCalledTimes(6)
    expect(listFilesystems).toHaveBeenCalledTimes(1)
    expect(collectDaemonsNow).toHaveBeenCalledTimes(1)
    // Un elenco servizi in cache non sovrascrive quello dello store.
    expect(mocks.syncDaemons).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(5_000)
    expect(listFilesystems).toHaveBeenCalledTimes(2)
    expect(collectDaemonsNow).toHaveBeenCalledTimes(2)

    // L'aggiornamento manuale rilegge tutto.
    await monitor.pollNow()
    expect(listFilesystems).toHaveBeenCalledTimes(3)
    expect(collectDaemonsNow).toHaveBeenCalledTimes(3)
    monitor.stop()
  })

  it('retries a slow source on the next check after an error', async () => {
    listFilesystems.mockRejectedValueOnce(new Error('mounts unreadable'))
    const monitor = useAlertMonitor()
    monitor.start()
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(listFilesystems).toHaveBeenCalledTimes(2)
    expect(useAlertsStore().sourceHealth.find((source) => source.source === 'filesystem')?.status).toBe('healthy')
    monitor.stop()
  })

  it('reschedules polling when the interval changes', async () => {
    const monitor = useAlertMonitor()
    monitor.start()
    await vi.advanceTimersByTimeAsync(0)
    collectResourcesNow.mockClear()

    monitor.setPollInterval(60_000)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(collectResourcesNow).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(55_000)
    expect(collectResourcesNow).toHaveBeenCalledTimes(1)

    monitor.setPollInterval(5_000)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(collectResourcesNow).toHaveBeenCalledTimes(2)
    monitor.stop()
  })

  it('checks in background at the cadence chosen in the preferences', async () => {
    const settings = useSettingsStore()
    await vi.advanceTimersByTimeAsync(0) // caricamento delle preferenze salvate
    const monitor = useAlertMonitorBackground()
    monitor.start()
    await vi.advanceTimersByTimeAsync(0)
    collectResourcesNow.mockClear()

    // Default 30 s
    await vi.advanceTimersByTimeAsync(29_000)
    expect(collectResourcesNow).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(collectResourcesNow).toHaveBeenCalledTimes(1)

    // La preferenza a 15 s si applica subito
    settings.set('backgroundCheckSeconds', 15)
    await vi.advanceTimersByTimeAsync(15_000)
    expect(collectResourcesNow).toHaveBeenCalledTimes(2)
    monitor.stop()
  })
})
