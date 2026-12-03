import { defineStore } from 'pinia'
import { shallowRef, computed, watch, type ShallowRef } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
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
  let dashboardRunning = false

  async function collectResourcesNow(): Promise<ResourcesSnapshot | null> {
    if (dashboardRunning && snapshot.value) return snapshot.value
    const sampled = await sampleResources()
    if (sampled) snapshot.value = sampled
    return sampled
  }

  async function collectSensorsNow(): Promise<SensorsSnapshot> {
    if (dashboardRunning && sensorsSampled) return sensors.value
    const sampled = await sampleSensors()
    sensors.value = sampled
    sensorsSampled = true
    return sampled
  }

  let tickCount = 0

  async function tick() {
    tickCount++

    const snap = await sampleResources()
    if (snap) {
      snapshot.value = snap
      pushHistory(cpuOverallHistory, snap.cpuOverallPercent)
      pushHistory(netRxHistory, snap.netRxRate)
      pushHistory(netTxHistory, snap.netTxRate)
      pushHistory(diskReadHistory, snap.diskReadRate)
      pushHistory(diskWriteHistory, snap.diskWriteRate)
    }

    if (tickCount % SENSORS_EVERY_N_TICKS === 0) {
      const s = await sampleSensors()
      sensors.value = s
      sensorsSampled = true
      if (s.cpuTempC !== null) pushHistory(cpuTempHistory, s.cpuTempC)
      if (s.gpuTempC !== null) pushHistory(gpuTempHistory, s.gpuTempC)
      if (s.cpuPowerW !== null) pushHistory(cpuPowerHistory, s.cpuPowerW)
      if (s.gpuPowerW !== null) pushHistory(gpuPowerHistory, s.gpuPowerW)
    }
  }

  const { pause, resume } = useIntervalFn(tick, 1000, { immediate: false })

  // Con la finestra nascosta o ridotta a icona il campionamento si ferma e
  // riparte quando torna visibile, se la dashboard e' ancora aperta.
  const visibility = useDocumentVisibility()
  let wanted = false

  function run() {
    dashboardRunning = true
    tickCount = 0
    sensorsSampler.startGpuStream()
    tick().then(() => resume())
  }

  function halt() {
    dashboardRunning = false
    pause()
    sensorsSampler.stopGpuStream()
  }

  function start() {
    wanted = true
    if (visibility.value !== 'hidden') run()
  }

  function stop() {
    wanted = false
    halt()
  }

  watch(visibility, (state) => {
    if (!wanted) return
    if (state === 'hidden') halt()
    else run()
  })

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
    start, stop,
  }
})