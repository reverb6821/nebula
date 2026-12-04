import { computed, ref, type MaybeRefOrGetter, toValue } from 'vue'
import { useMutationObserver, usePreferredReducedMotion, useTransition } from '@vueuse/core'

// Valore numerico che scorre verso quello nuovo invece di cambiare di
// colpo, con la stessa durata delle transizioni CSS di RingGauge e
// CoreBars. Con "riduci animazioni" (classe `reduce-motion` su <html>,
// impostata dalle preferenze, o preferenza di sistema) il valore cambia
// subito.
export const TWEEN_MS = 700

function useReducedMotion() {
  const system = usePreferredReducedMotion()
  const root = typeof document !== 'undefined' ? document.documentElement : null
  const app = ref(root?.classList.contains('reduce-motion') ?? false)
  if (root) {
    useMutationObserver(root, () => {
      app.value = root.classList.contains('reduce-motion')
    }, { attributes: true, attributeFilter: ['class'] })
  }
  return computed(() => app.value || system.value === 'reduce')
}

export function useTweened(source: MaybeRefOrGetter<number>) {
  const reduced = useReducedMotion()
  const target = computed(() => {
    const value = toValue(source)
    return Number.isFinite(value) ? value : 0
  })
  return useTransition(target, {
    duration: TWEEN_MS,
    // ease-out, come `ease-out` delle transizioni CSS.
    transition: [0, 0, 0.58, 1],
    disabled: reduced,
  })
}
