import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'

// Scorrimento continuo per i grafici live (TrendChart, SparkLine).
// Senza, ogni nuovo campione sposta di colpo tutta la linea di un passo
// a sinistra e il grafico "scatta". Qui, quando le serie sono avanzate di
// un campione, il disegno parte traslato a destra di un passo (stessa
// posizione del frame precedente) e scivola a 0 con una transizione
// lineare lunga quanto l'intervallo tra due campioni. Il punto uscito a
// sinistra resta disegnato fuori dal riquadro durante lo scorrimento.
// Ogni altro cambiamento (cambio intervallo, dati ricampionati) si
// applica subito, come prima.

const MIN_DURATION_MS = 200
const MAX_DURATION_MS = 1500
const DEFAULT_DURATION_MS = 1000

// Vero se `curr` e' `prev` avanzato di un campione: tutti i valori
// precedenti (meno il piu' vecchio, se la finestra era piena) seguiti da
// uno nuovo.
export function isShiftedByOne(prev: readonly number[], curr: readonly number[], points: number): boolean {
  if (curr.length < 2 || curr.length > points) return false
  const full = prev.length === points && curr.length === points
  const growing = curr.length === prev.length + 1
  if (!full && !growing) return false
  const kept = curr.length - 1
  const offset = prev.length - kept
  for (let i = 0; i < kept; i++) {
    if (prev[offset + i] !== curr[i]) return false
  }
  return true
}

function sameSeries(a: readonly number[][], b: readonly number[][]): boolean {
  return a.length === b.length && a.every((values, i) => {
    const other = b[i]!
    return values === other || (values.length === other.length && values.every((v, j) => v === other[j]))
  })
}

export function clampDuration(intervalMs: number): number {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return DEFAULT_DURATION_MS
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, intervalMs))
}

// `series`: valori di ogni linea del grafico. `points`: punti in
// larghezza. `step`: distanza in unita' del viewBox tra due punti.
export function useChartScroll(
  series: () => number[][],
  points: () => number,
  step: () => number,
) {
  const offset = ref(0)
  const animating = ref(false)
  const duration = ref(DEFAULT_DURATION_MS)
  // Valore uscito a sinistra per ogni serie, disegnato a x = -step.
  const leads: Ref<(number | null)[]> = ref([])
  let lastUpdate = 0
  let frame = 0

  watch(series, (curr, prev) => {
    // Stessi valori in array nuovi (es. un `.slice()` rieseguito a ogni
    // render del genitore): nessun campione nuovo, lo scorrimento in corso
    // non va interrotto.
    if (prev !== undefined && sameSeries(prev, curr)) return
    cancelAnimationFrame(frame)
    const now = performance.now()
    const n = points()
    const shifted = prev !== undefined
      && curr.length === prev.length
      && curr.length > 0
      && curr.every((values, i) => isShiftedByOne(prev[i]!, values, n))

    animating.value = false
    if (!shifted) {
      leads.value = curr.map(() => null)
      offset.value = 0
      lastUpdate = now
      return
    }

    duration.value = clampDuration(lastUpdate ? now - lastUpdate : DEFAULT_DURATION_MS)
    lastUpdate = now
    leads.value = curr.map((values, i) => (values.length === n ? prev![i]![0] ?? null : null))
    offset.value = step()
    // Due frame: il primo applica la posizione iniziale senza transizione,
    // il secondo avvia lo scorrimento verso 0.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        animating.value = true
        offset.value = 0
      })
    })
  })

  onScopeDispose(() => cancelAnimationFrame(frame))

  const style = computed(() => ({
    transform: `translateX(${offset.value}px)`,
    transition: animating.value ? `transform ${duration.value}ms linear` : 'none',
  }))

  return { style, leads }
}
