import { tryOnScopeDispose } from '@vueuse/core'

// Campionamento a cadenza fissa senza sovrapposizioni. A differenza di
// setInterval/useIntervalFn il tick successivo parte solo quando il
// precedente e' finito, e l'attesa sottrae la durata del tick: i campioni
// restano a `intervalMs` l'uno dall'altro anche se un tick dura qualche
// centinaio di millisecondi. Con un tick piu' lungo dell'intervallo il
// successivo parte subito, senza accodarne altri.
//
// `resume` esegue subito un tick, poi continua; `pause` ferma il ciclo
// (un tick gia' in corso finisce, ma non ne pianifica altri).
export function useSampleLoop(tick: () => Promise<void>, intervalMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null
  // Ogni resume apre un nuovo ciclo: un tick del ciclo precedente che
  // finisce dopo un pause/resume non ne pianifica un secondo in parallelo.
  let cycle = 0
  let active = false

  async function step(id: number) {
    const startedAt = Date.now()
    try {
      await tick()
    } catch {
      // Un campione fallito non ferma il ciclo: si riprova al prossimo.
    }
    if (!active || id !== cycle) return
    const wait = Math.max(0, intervalMs - (Date.now() - startedAt))
    timer = setTimeout(() => { void step(id) }, wait)
  }

  function resume() {
    if (active) return
    active = true
    cycle++
    void step(cycle)
  }

  function pause() {
    active = false
    cycle++
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  tryOnScopeDispose(pause)

  return { pause, resume }
}
