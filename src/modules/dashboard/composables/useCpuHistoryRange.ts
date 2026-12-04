import { computed, shallowRef, type Ref } from 'vue'

// Storia CPU per il selettore 1m / 5m / 15m della card Processor.
// Lo store delle risorse tiene solo gli ultimi 60 secondi: qui si
// accumulano gli stessi campioni (uno al secondo, mentre la Overview e'
// aperta) fino a 15 minuti, senza toccare lo store ne' la raccolta dati.

export type CpuRange = '1m' | '5m' | '15m'

export const CPU_RANGE_SECONDS: Record<CpuRange, number> = { '1m': 60, '5m': 300, '15m': 900 }

// Punti disegnati nel grafico per ogni intervallo.
export const CHART_POINTS = 60

const MAX_SAMPLES = CPU_RANGE_SECONDS['15m']

// A livello di modulo: sopravvive al cambio di pagina finche' l'app e' aperta.
const samples = shallowRef<number[]>([])

export function recordCpuSample(value: number) {
  if (!Number.isFinite(value)) return
  samples.value = [...samples.value.slice(-(MAX_SAMPLES - 1)), value]
}

export function resetCpuSamples() {
  samples.value = []
}

// Media a blocchi dalla fine: l'ultimo punto e' sempre il blocco piu' recente.
export function downsample(values: number[], seconds: number, points = CHART_POINTS): number[] {
  const window = values.slice(-seconds)
  const bucket = Math.max(1, Math.round(seconds / points))
  if (bucket === 1) return window
  const out: number[] = []
  for (let end = window.length; end > 0; end -= bucket) {
    const chunk = window.slice(Math.max(0, end - bucket), end)
    out.unshift(chunk.reduce((sum, v) => sum + v, 0) / chunk.length)
  }
  return out
}

export function useCpuHistoryRange(range: Ref<CpuRange>) {
  const values = computed(() => downsample(samples.value, CPU_RANGE_SECONDS[range.value]))
  return { values, points: CHART_POINTS }
}
