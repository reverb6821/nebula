import { readSystemStats, runProgram, spawnStream, type CmdStream } from '@/composables/useNativeCmd'
import type { SensorsSnapshot } from '@/types/resources'

// ─── Dipendenze reali di questo file (non npm — pacchetti di sistema) ──────
// - `sensors -j` (pacchetto lm-sensors): temperatura CPU/GPU integrata.
//   Va eseguito `sensors-detect` una volta sul sistema perché esponga dati;
//   se lm-sensors non è installato, torniamo sempre null (nessun crash).
// - /sys/class/powercap/intel-rapl:0/energy_uj: potenza pacchetto CPU,
//   SOLO su CPU Intel con RAPL esposto dal kernel. Su AMD/ARM non esiste:
//   cpuPowerW resta null.
// - `nvidia-smi`: temperatura e potenza GPU, SOLO se hai una GPU NVIDIA con
//   driver proprietario installato. Per GPU AMD/Intel integrate la
//   temperatura arriva da lm-sensors (chip amdgpu/i915), ma non la potenza
//   (non c'è un equivalente RAPL-like universale per le GPU non-NVIDIA).

const NVIDIA_QUERY = ['--query-gpu=temperature.gpu,power.draw', '--format=csv,noheader,nounits']
// Stringa costante: nvidia-smi resta vivo e stampa una riga ogni 3s, invece
// di essere riavviato a ogni campione (l'avvio del driver e' la parte cara).
const NVIDIA_LOOP_MS = 3000
const NVIDIA_STREAM_CMD = `nvidia-smi ${NVIDIA_QUERY.join(' ')} -lms ${NVIDIA_LOOP_MS}`

const CPU_CHIP_RE = /^(coretemp|k10temp|zenpower|cpu)/i
const CPU_LABEL_RE = /package|tdie|tctl/i
const GPU_CHIP_RE = /^(amdgpu|nouveau|radeon|i915)/i

function extractTemps(chip: Record<string, unknown>): number[] {
  const temps: number[] = []
  for (const key of Object.keys(chip)) {
    const entry = chip[key]
    if (entry && typeof entry === 'object') {
      for (const [field, value] of Object.entries(entry as Record<string, unknown>)) {
        if (/^temp\d*_input$/.test(field) && typeof value === 'number') {
          temps.push(value)
        }
      }
    }
  }
  return temps
}

function parseSensorsJson(raw: string): { cpuTempC: number | null; gpuTempC: number | null } {
  let cpuTempC: number | null = null
  let gpuTempC: number | null = null

  try {
    const data = JSON.parse(raw) as Record<string, Record<string, unknown>>
    for (const chipName of Object.keys(data)) {
      const chip = data[chipName]!

      if (CPU_CHIP_RE.test(chipName) && cpuTempC === null) {
        const packageLabel = Object.keys(chip).find((k) => CPU_LABEL_RE.test(k))
        if (packageLabel) {
          const temps = extractTemps({ [packageLabel]: chip[packageLabel] })
          if (temps.length) cpuTempC = temps[0]!
        }
        if (cpuTempC === null) {
          // Nessuna etichetta "Package"/"Tdie": media di tutti i core come stima
          const temps = extractTemps(chip)
          if (temps.length) cpuTempC = temps.reduce((a, b) => a + b, 0) / temps.length
        }
      }

      if (GPU_CHIP_RE.test(chipName) && gpuTempC === null) {
        const temps = extractTemps(chip)
        if (temps.length) gpuTempC = temps[0]!
      }
    }
  } catch {
    // `sensors` non installato, o output vuoto/non-JSON: entrambi restano null
  }

  return { cpuTempC, gpuTempC }
}

function parseNvidiaSmi(raw: string): { gpuTempC: number | null; gpuPowerW: number | null } {
  const line = raw.trim().split('\n')[0]
  if (!line) return { gpuTempC: null, gpuPowerW: null }

  const [tempStr, powerStr] = line.split(',').map((s) => s.trim())
  const gpuTempC = tempStr ? parseFloat(tempStr) : NaN
  const gpuPowerW = powerStr ? parseFloat(powerStr) : NaN

  return {
    gpuTempC: isNaN(gpuTempC) ? null : gpuTempC,
    gpuPowerW: isNaN(gpuPowerW) ? null : gpuPowerW,
  }
}

// Factory: tiene il campione RAPL precedente per calcolare la potenza come
// delta di energia / tempo (stesso principio del CPU% da /proc/stat).
// Il contatore energy_uj si azzera (wrap) al superamento di un tetto
// massimo: se il delta risulta negativo il campione viene scartato invece
// di mostrare un valore negativo privo di senso.
//
// La GPU NVIDIA si legge da uno stream `nvidia-smi -lms` mentre la
// dashboard e' aperta (startGpuStream/stopGpuStream); senza stream attivo
// (es. monitor avvisi in background) `sample` fa una lettura singola.
// Un programma assente (lm-sensors o nvidia-smi) viene ricordato e non
// piu' rilanciato.
export function createSensorsSampler() {
  let prevEnergyUj: number | null = null
  let prevTimestamp = 0

  let sensorsMissing = false
  let nvidiaMissing = false
  let gpu: { gpuTempC: number | null; gpuPowerW: number | null } = { gpuTempC: null, gpuPowerW: null }
  let gpuStream: CmdStream | null = null
  let gpuStreamWanted = false
  let gpuBuffer = ''

  async function readSensorsJson(): Promise<string> {
    if (sensorsMissing) return ''
    try {
      return (await runProgram('sensors', ['-j'])).stdout
    } catch {
      sensorsMissing = true
      return ''
    }
  }

  async function readNvidiaOnce(): Promise<void> {
    if (nvidiaMissing) return
    try {
      const { stdout, exitCode } = await runProgram('nvidia-smi', NVIDIA_QUERY)
      gpu = exitCode === 0 ? parseNvidiaSmi(stdout) : { gpuTempC: null, gpuPowerW: null }
    } catch {
      nvidiaMissing = true
    }
  }

  function startGpuStream() {
    gpuStreamWanted = true
    if (nvidiaMissing || gpuStream) return
    gpuBuffer = ''
    spawnStream(NVIDIA_STREAM_CMD, {
      onStdout(data) {
        const lines = (gpuBuffer + data).split('\n')
        gpuBuffer = lines.pop() ?? ''
        const last = lines.filter((l) => l.trim()).pop()
        if (last !== undefined) gpu = parseNvidiaSmi(last)
      },
      onExit(code) {
        gpuStream = null
        // 127: comando non trovato dalla shell.
        if (code === 127) nvidiaMissing = true
      },
    }).then((handle) => {
      if (gpuStreamWanted) gpuStream = handle
      else void handle.stop()
    }).catch(() => {
      nvidiaMissing = true
    })
  }

  function stopGpuStream() {
    gpuStreamWanted = false
    void gpuStream?.stop()
    gpuStream = null
  }

  async function sample(): Promise<SensorsSnapshot> {
    const [sensorsRaw, stats] = await Promise.all([
      readSensorsJson(),
      readSystemStats(),
      gpuStream ? Promise.resolve() : readNvidiaOnce(),
    ])

    const { cpuTempC, gpuTempC: sensorsGpuTemp } = parseSensorsJson(sensorsRaw)

    const now = Date.now()
    let cpuPowerW: number | null = null
    const energyUj = parseInt(stats.raplEnergyUj.trim(), 10)

    if (!isNaN(energyUj)) {
      if (prevEnergyUj !== null) {
        const dUj = energyUj - prevEnergyUj
        const dt = (now - prevTimestamp) / 1000
        if (dUj >= 0 && dt > 0) cpuPowerW = dUj / 1_000_000 / dt
      }
      prevEnergyUj = energyUj
      prevTimestamp = now
    }

    return {
      cpuTempC,
      gpuTempC: gpu.gpuTempC ?? sensorsGpuTemp,
      cpuPowerW,
      gpuPowerW: gpu.gpuPowerW,
    }
  }

  return { sample, startGpuStream, stopGpuStream }
}
