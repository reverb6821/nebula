import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { Daemon } from '@/types/daemon'
import type { Process } from '@/types/process'
import type { FsEntry, ResourcesSnapshot, SensorsSnapshot } from '@/types/resources'
import type {
  AlertCategory,
  AlertEvent,
  AlertPreset,
  NormalizedDaemonRecord,
  NormalizedFilesystemRecord,
  NormalizedNetworkRecord,
  NormalizedProcessRecord,
  NormalizedResourceRecord,
  NormalizedSensorRecord,
  NormalizedSnapshot,
  SourceHealth,
} from '@/types/alert'
import { useAlertsStore } from '@/modules/alerts/store'
import { evaluateAlert } from '@/modules/alerts/utils/evaluateAlert'
import { ALERT_PRESETS } from '@/modules/alerts/utils/alertPresets'
import { useResourcesStore } from '@/modules/dashboard/store'
import { listFilesystems } from '@/modules/dashboard/composables/useFileSystemApi'
import { useProcessesStore } from '@/modules/process/store'
import { useDaemonsStore } from '@/modules/daemons/store'
import { notifyAlerts } from '@/modules/alerts/composables/useAlertNotifications'
import { useSettingsStore } from '@/modules/settings/store'

// Cadenza piena quando una vista mostra gli alert (Overview, Alerts);
// in background resta attiva solo per badge sidebar e notifiche.
export const POLL_INTERVAL_MS = 5_000
// Default della cadenza in background; quella effettiva viene dalle
// Preferenze (Notifiche > Controllo in background).
export const BACKGROUND_POLL_INTERVAL_MS = 30_000
// Spazio dei filesystem e stato dei servizi cambiano lentamente e costano
// di piu' da leggere (statvfs su ogni mount, `systemctl`): a cadenza piena
// si rileggono al massimo ogni 30 s, CPU/memoria/processi a ogni controllo.
export const SLOW_SOURCE_INTERVAL_MS = 30_000

interface Collection<T> {
  value: T
  error: unknown
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function sourceHealth(
  source: string,
  category: AlertCategory,
  status: SourceHealth['status'],
  message: string,
  now: number,
): SourceHealth {
  return { source, category, status, message, updatedAt: now }
}

async function isolate<T>(collector: () => Promise<T>): Promise<Collection<T | null>> {
  try {
    return { value: await collector(), error: null }
  } catch (error) {
    return { value: null, error }
  }
}

// Raccoglitore che riusa l'ultimo valore letto per `maxAgeMs`. Un errore
// non viene memorizzato: il controllo successivo riprova. `fresh` dice se
// il valore e' stato appena letto.
function cachedCollector<T>(collector: () => Promise<T>, maxAgeMs: number) {
  let last: { value: T; at: number } | null = null
  return async (now: number, force: boolean): Promise<{ value: T; fresh: boolean }> => {
    if (!force && last && now - last.at < maxAgeMs) return { value: last.value, fresh: false }
    const value = await collector()
    last = { value, at: now }
    return { value, fresh: true }
  }
}

function normalizeResources(snapshot: ResourcesSnapshot | null): NormalizedResourceRecord[] {
  if (!snapshot) return []
  return [{
    resourceKey: 'host',
    cpuOverallPercent: snapshot.cpuOverallPercent,
    memUsedPercent: snapshot.memUsedPercent,
    swapUsedPercent: snapshot.swapUsedPercent,
  }]
}

function normalizeFilesystems(entries: FsEntry[]): NormalizedFilesystemRecord[] {
  return entries.map((entry) => ({
    resourceKey: entry.mount,
    mount: entry.mount,
    usedPercent: entry.usedPercent,
    availBytes: entry.availBytes,
  }))
}

function normalizeProcesses(processes: Process[]): NormalizedProcessRecord[] {
  return processes.map((process) => ({
    resourceKey: String(process.pid),
    pid: process.pid,
    name: process.name,
    cpuPercent: process.cpuPercent,
    memPercent: process.memPercent,
    status: process.status,
  }))
}

function normalizeDaemons(daemons: Daemon[]): NormalizedDaemonRecord[] {
  return daemons.map((daemon) => ({
    resourceKey: daemon.name,
    name: daemon.name,
    status: daemon.status,
    pid: daemon.pid ?? null,
  }))
}

function normalizeSensors(sensors: SensorsSnapshot): NormalizedSensorRecord[] {
  return [
    { resourceKey: 'cpu', name: 'CPU', temperatureC: sensors.cpuTempC },
    { resourceKey: 'gpu', name: 'GPU', temperatureC: sensors.gpuTempC },
  ]
}

function normalizeNetwork(snapshot: ResourcesSnapshot | null): NormalizedNetworkRecord[] {
  if (!snapshot) return []
  return [{
    resourceKey: 'aggregate',
    interface: 'aggregate',
    rxErrors: null,
    txErrors: null,
    connected: null,
  }]
}

type NormalizedRecord =
  | NormalizedResourceRecord
  | NormalizedFilesystemRecord
  | NormalizedProcessRecord
  | NormalizedDaemonRecord
  | NormalizedSensorRecord
  | NormalizedNetworkRecord

function valueFor(preset: AlertPreset, record: NormalizedRecord): number | null {
  if (preset.metric === 'failedStatus') {
    return 'status' in record && record.status === 'failed' ? 1 : 0
  }
  if (preset.metric === 'errorCount') {
    const rx = 'rxErrors' in record ? record.rxErrors : null
    const tx = 'txErrors' in record ? record.txErrors : null
    return typeof rx === 'number' && typeof tx === 'number' ? rx + tx : null
  }
  const value = (record as unknown as Record<string, unknown>)[preset.metric]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function recordsFor(snapshot: NormalizedSnapshot, category: AlertCategory): NormalizedRecord[] {
  switch (category) {
    case 'resources': return snapshot.resources
    case 'storage': return snapshot.filesystems
    case 'processes': return snapshot.processes
    case 'services': return snapshot.daemons
    case 'temperatures': return snapshot.sensors
    case 'network': return snapshot.network
  }
}

export function useAlertMonitor() {
  const alertsStore = useAlertsStore()
  const resourcesStore = useResourcesStore()
  const processesStore = useProcessesStore()
  const daemonsStore = useDaemonsStore()
  const isRunning = ref(false)
  const isLoading = ref(false)
  const error = ref<string | null>(null)
  let interval: ReturnType<typeof setInterval> | null = null
  let intervalMs = POLL_INTERVAL_MS
  let generation = 0

  const collectFilesystems = cachedCollector(() => listFilesystems(), SLOW_SOURCE_INTERVAL_MS)
  const collectDaemons = cachedCollector(() => daemonsStore.collectNow(), SLOW_SOURCE_INTERVAL_MS)

  async function collectSnapshot(now: number, force: boolean): Promise<{ snapshot: NormalizedSnapshot; health: SourceHealth[]; daemons: Collection<Daemon[] | null>; daemonsFresh: boolean }> {
    const [resources, sensors, filesystemsRead, processes, daemonsRead] = await Promise.all([
      isolate(() => resourcesStore.collectResourcesNow()),
      isolate(() => resourcesStore.collectSensorsNow()),
      isolate(() => collectFilesystems(now, force)),
      isolate(() => processesStore.collectNow()),
      isolate(() => collectDaemons(now, force)),
    ])
    const filesystems = { value: filesystemsRead.value?.value ?? null, error: filesystemsRead.error }
    const daemons = { value: daemonsRead.value?.value ?? null, error: daemonsRead.error }

    const health: SourceHealth[] = []
    const healthy = (source: string, category: AlertCategory) =>
      health.push(sourceHealth(source, category, 'healthy', 'Source available', now))
    const degraded = (source: string, category: AlertCategory, error: unknown) =>
      health.push(sourceHealth(source, category, 'degraded', messageFor(error), now))

    if (resources.error) degraded('resources', 'resources', resources.error)
    else if (resources.value) healthy('resources', 'resources')
    else degraded('resources', 'resources', 'Resource sample unavailable')

    if (sensors.error) degraded('sensors', 'temperatures', sensors.error)
    else if (sensors.value && Object.values(sensors.value).some((value) => value !== null)) healthy('sensors', 'temperatures')
    else degraded('sensors', 'temperatures', 'Hardware sensors unavailable')

    if (filesystems.error) degraded('filesystem', 'storage', filesystems.error)
    else healthy('filesystem', 'storage')

    if (processes.error) degraded('processes', 'processes', processes.error)
    else healthy('processes', 'processes')

    if (daemons.error) degraded('daemons', 'services', daemons.error)
    else healthy('daemons', 'services')

    // Nessuna sorgente di metriche di rete (errori interfaccia, link) e'
    // ancora implementata: non la si registra come "degradata", altrimenti
    // banner e card di stato resterebbero sempre accesi su un sistema sano.

    const resourceSnapshot = resources.value
    return {
      snapshot: {
        timestamp: now,
        resources: normalizeResources(resourceSnapshot),
        filesystems: normalizeFilesystems(filesystems.value ?? []),
        processes: normalizeProcesses(processes.value ?? []),
        daemons: normalizeDaemons(daemons.value ?? []),
        sensors: normalizeSensors(sensors.value ?? { cpuTempC: null, gpuTempC: null, cpuPowerW: null, gpuPowerW: null }),
        network: normalizeNetwork(resourceSnapshot),
      },
      health,
      daemons,
      daemonsFresh: daemonsRead.value?.fresh ?? false,
    }
  }

  // `force`: rilegge anche le sorgenti lente (aggiornamento manuale, primo
  // controllo). I controlli periodici passano false.
  async function pollNow(force = true) {
    const currentGeneration = generation
    const now = Date.now()
    isLoading.value = true
    try {
      const { snapshot, health, daemons, daemonsFresh } = await collectSnapshot(now, force)
      if (currentGeneration !== generation) return

      error.value = null
      // L'elenco servizi e' gia' stato raccolto: lo si riusa per tenere
      // aggiornati badge sidebar e lista "Needs attention".
      // Solo se appena letto: un elenco in cache potrebbe sovrascrivere
      // quello piu' recente caricato dalla vista Services.
      if (daemons.value && daemonsFresh) daemonsStore.syncDaemons(daemons.value)
      health.forEach((record) => alertsStore.recordSourceHealth(record))
      const triggered: AlertEvent[] = []
      const resolved: AlertEvent[] = []
      for (const preset of ALERT_PRESETS) {
        for (const record of recordsFor(snapshot, preset.category)) {
          const resourceKey = String(record.resourceKey ?? 'unknown')
          const identity = `${preset.key}:${resourceKey}`
          const evaluation = evaluateAlert(
            preset,
            resourceKey,
            valueFor(preset, record),
            snapshot.timestamp,
            alertsStore.evaluationStateFor(identity),
          )
          alertsStore.setEvaluationState(identity, evaluation.nextState)
          const event = alertsStore.applyEvaluation(evaluation)
          if (event && evaluation.transition === 'triggered') triggered.push(event)
          if (event && evaluation.transition === 'resolved') resolved.push(event)
        }
      }
      // Una sola notifica per controllo, anche se scattano piu' avvisi.
      await notifyAlerts(triggered, resolved)
    } catch (pollError) {
      if (currentGeneration === generation) error.value = messageFor(pollError)
    } finally {
      if (currentGeneration === generation) isLoading.value = false
    }
  }

  function start() {
    if (isRunning.value) return
    isRunning.value = true
    generation++
    void pollNow()
    interval = setInterval(() => { void pollNow(false) }, intervalMs)
  }

  // Cambia la cadenza senza perdere lo stato; se e' in esecuzione riavvia
  // solo il timer (nessun poll extra).
  function setPollInterval(ms: number) {
    if (ms === intervalMs) return
    intervalMs = ms
    if (interval === null) return
    clearInterval(interval)
    interval = setInterval(() => { void pollNow(false) }, intervalMs)
  }

  function stop() {
    if (interval !== null) {
      clearInterval(interval)
      interval = null
    }
    isRunning.value = false
    generation++
  }

  return { start, stop, isRunning, isLoading, error, pollNow, setPollInterval }
}

// Istanza unica condivisa: avviata una volta da AppShell e letta dalle
// viste (stato di caricamento/errore) senza avviarne altre. Cosi' banner
// Overview, badge sidebar e pagina Alerts leggono gli stessi eventi.
let sharedMonitor: ReturnType<typeof useAlertMonitor> | null = null

export function useSharedAlertMonitor() {
  sharedMonitor ??= useAlertMonitor()
  return sharedMonitor
}

// Viste che mostrano gli alert: finche' almeno una e' montata il monitor
// condiviso gira a POLL_INTERVAL_MS, altrimenti a BACKGROUND_POLL_INTERVAL_MS.
let alertViewers = 0

function backgroundIntervalMs(): number {
  const seconds = useSettingsStore().state.backgroundCheckSeconds
  return seconds > 0 ? seconds * 1000 : BACKGROUND_POLL_INTERVAL_MS
}

function applyViewerCadence(monitor: ReturnType<typeof useAlertMonitor>) {
  monitor.setPollInterval(alertViewers > 0 ? POLL_INTERVAL_MS : backgroundIntervalMs())
}

export function useAlertMonitorViewer() {
  const monitor = useSharedAlertMonitor()
  onMounted(() => {
    alertViewers += 1
    applyViewerCadence(monitor)
    // Dati freschi entrando nella vista, senza attendere il prossimo tick lento.
    if (alertViewers === 1 && monitor.isRunning.value) void monitor.pollNow()
  })
  onUnmounted(() => {
    alertViewers = Math.max(0, alertViewers - 1)
    applyViewerCadence(monitor)
  })
  return monitor
}

export function useAlertMonitorBackground() {
  const monitor = useSharedAlertMonitor()
  applyViewerCadence(monitor)
  // La cadenza in background segue la preferenza (anche dopo il caricamento
  // asincrono delle impostazioni salvate).
  watch(() => useSettingsStore().state.backgroundCheckSeconds, () => applyViewerCadence(monitor))
  return monitor
}
