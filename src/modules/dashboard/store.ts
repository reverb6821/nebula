import { defineStore } from 'pinia'
import { shallowRef, computed, watch, type ShallowRef } from 'vue'
import { useDocumentVisibility } from '@vueuse/core'
import { useSampleLoop } from '@/composables/useSampleLoop'
import type { ResourcesSnapshot, SensorsSnapshot } from '@/types/resources'
import { createResourcesSampler } from './composables/useResourcesApi'
import { createSensorsSampler } from './composables/useSensorsApi'

const HISTORY_LENGTH = 60 // secondi
const SENSORS_EVERY_N_TICKS = 3 // sensors/nvidia-smi pesano di più di un `cat /proc/*`

// Nuovo array invece di push/shift sul ref: con shallowRef ogni serie
// notifica una sola modifica per tick, non una per indice spostato.
function pushHistory(history: ShallowRef<number[]>, value: number) {
  history.value = [...history.value.slice(-(HISTORY_LENGTH - 1)), value]
}

function average(arr: number[]): number | null {
  if (arr.length === 0) return null
  return arr.reduce((a, b) => a + b, 0) / arr.length
}

export const useResourcesStore = defineStore('resources', () => {
  // Sostituiti per intero a ogni campione: niente proxy profondi.
  const snapshot = shallowRef<ResourcesSnapshot | null>(null)
  const sensors = shallowRef<SensorsSnapshot>({
    cpuTempC: null, gpuTempC: null, cpuPowerW: null, gpuPowerW: null,
  })

  const cpuOverallHistory = shallowRef<number[]>([])
  const netRxHistory = shallowRef<number[]>([])
  const netTxHistory = shallowRef<number[]>([])
  const diskReadHistory  = shallowRef<number[]>([])
  const diskWriteHistory = shallowRef<number[]>([])
  const cpuTempHistory  = shallowRef<number[]>([])
  const gpuTempHistory  = shallowRef<number[]>([])
  const cpuPowerHistory = shallowRef<number[]>([])
  const gpuPowerHistory = shallowRef<number[]>([])

  const sampleResources = createResourcesSampler()
  const sensorsSampler = createSensorsSampler()
  const sampleSensors = sensorsSampler.sample
  let sensorsSampled = false

  // Due tipi di consumatori dello stesso campionamento a 1 s:
  // - la Overview (`start`/`stop`): snapshot, storie, sensori e stream GPU;
  // - le card che mostrano solo i valori correnti (`attachMeters`, es. la
  //   card Load di Processes): solo snapshot.
  // Un solo sampler per tutti, invece di uno per vista: il monitor avvisi
  // riusa lo snapshot gia' pronto (collectResourcesNow).
  let dashboardWanted = false
  let meterViewers = 0
  let sampling = false
  let gpuStreaming = false

  async function collectResourcesNow(): Promise<ResourcesSnapshot | null> {
    if (sampling && snapshot.value) return snapshot.value
    const sampled = await sampleResources()
    if (sampled) snapshot.value = sampled
    return sampled
  }

  async function collectSensorsNow(): Promise<SensorsSnapshot> {
    if (gpuStreaming && sensorsSampled) return sensors.value
    const sampled = await sampleSensors()
    sensors.value = sampled
    sensorsSampled = true
    return sampled
  }

  let tickCount = 0
  let sensorsInFlight = false

  // Fuori dal tick: la lettura dei sensori (e nvidia-smi one-shot senza
  // stream) non deve ritardare il campione delle risorse, altrimenti un
  // tick su tre arriverebbe in ritardo e le animazioni perderebbero il passo.
  async function refreshSensors() {
    if (sensorsInFlight) return
    sensorsInFlight = true
    try {
      const s = await sampleSensors()
      if (!dashboardWanted) return
      sensors.value = s
      sensorsSampled = true
      if (s.cpuTempC !== null) pushHistory(cpuTempHistory, s.cpuTempC)
      if (s.gpuTempC !== null) pushHistory(gpuTempHistory, s.gpuTempC)
      if (s.cpuPowerW !== null) pushHistory(cpuPowerHistory, s.cpuPowerW)
      if (s.gpuPowerW !== null) pushHistory(gpuPowerHistory, s.gpuPowerW)
    } finally {
      sensorsInFlight = false
    }
  }

  async function tick() {
    const snap = await sampleResources()
    if (snap) {
      snapshot.value = snap
      if (dashboardWanted) {
        pushHistory(cpuOverallHistory, snap.cpuOverallPercent)
        pushHistory(netRxHistory, snap.netRxRate)
        pushHistory(netTxHistory, snap.netTxRate)
        pushHistory(diskReadHistory, snap.diskReadRate)
        pushHistory(diskWriteHistory, snap.diskWriteRate)
      }
    }

    if (dashboardWanted) {
      tickCount++
      if (tickCount % SENSORS_EVERY_N_TICKS === 0) void refreshSensors()
    }
  }

  const { pause, resume } = useSampleLoop(tick, 1000)

  // Con la finestra nascosta o ridotta a icona il campionamento si ferma e
  // riparte quando torna visibile, se qualcuno lo mostra ancora.
  const visibility = useDocumentVisibility()

  function sync() {
    const visible = visibility.value !== 'hidden'
    const wantGpu = visible && dashboardWanted
    const wantSampling = visible && (dashboardWanted || meterViewers > 0)

    if (wantGpu && !gpuStreaming) {
      gpuStreaming = true
      tickCount = 0
      sensorsSampler.startGpuStream()
    } else if (!wantGpu && gpuStreaming) {
      gpuStreaming = false
      sensorsSampler.stopGpuStream()
    }

    if (wantSampling && !sampling) {
      sampling = true
      resume()
    } else if (!wantSampling && sampling) {
      sampling = false
      pause()
    }
  }

  function start() {
    dashboardWanted = true
    sync()
  }

  function stop() {
    dashboardWanted = false
    sync()
  }

  // Ritorna la funzione di stacco, da chiamare all'unmount.
  function attachMeters(): () => void {
    meterViewers++
    sync()
    let attached = true
    return () => {
      if (!attached) return
      attached = false
      meterViewers--
      sync()
    }
  }

  watch(visibility, sync)

  const netMaxRate = computed(() =>
    Math.max(1024 * 1024, ...netRxHistory.value, ...netTxHistory.value),
  )
  const diskMaxRate = computed(() =>
    Math.max(1024 * 1024, ...diskReadHistory.value, ...diskWriteHistory.value),
  )

  const cpuTempAvg  = computed(() => average(cpuTempHistory.value))
  const gpuTempAvg  = computed(() => average(gpuTempHistory.value))
  const cpuPowerAvg = computed(() => average(cpuPowerHistory.value))
  const gpuPowerAvg = computed(() => average(gpuPowerHistory.value))

  const sensorsUnavailable = computed(
    () =>
      sensors.value.cpuTempC === null &&
      sensors.value.gpuTempC === null &&
      sensors.value.cpuPowerW === null &&
      sensors.value.gpuPowerW === null,
  )

  return {
    snapshot, sensors, sensorsUnavailable,
    cpuOverallHistory,
    netRxHistory, netTxHistory, diskReadHistory, diskWriteHistory,
    cpuTempHistory, gpuTempHistory, cpuPowerHistory, gpuPowerHistory,
    cpuTempAvg, gpuTempAvg, cpuPowerAvg, gpuPowerAvg,
    netMaxRate, diskMaxRate,
    collectResourcesNow, collectSensorsNow,
    start, stop, attachMeters,
  }
})