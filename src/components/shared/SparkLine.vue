<script setup lang="ts">
import { computed } from 'vue'
import { useChartScroll } from '@/composables/useChartScroll'
import { useTweened } from '@/composables/useTweened'

// Linea senza assi per KPI compatti (es. rete in System health).
const props = withDefaults(defineProps<{
  values: number[]
  max: number
  color: string
  height?: number
  points?: number
}>(), { height: 34 })

const WIDTH = 300

// Un cambio di scala scorre invece di far saltare tutta la linea.
const maxShown = useTweened(() => props.max)

const pointCount = () => props.points ?? props.values.length

// Scorrimento continuo a ogni nuovo campione, come TrendChart.
const { style: scrollStyle, leads } = useChartScroll(
  () => [props.values],
  pointCount,
  () => (pointCount() > 1 ? WIDTH / (pointCount() - 1) : 0),
)

const d = computed(() => {
  const n = pointCount()
  if (props.values.length < 2 || n < 2) return ''
  const lead = leads.value[0] ?? null
  const offset = Math.max(0, n - props.values.length)
  const all = lead === null ? props.values : [lead, ...props.values]
  const first = lead === null ? offset : offset - 1
  const max = maxShown.value > 0 ? maxShown.value : 1
  return all
    .map((v, i) => {
      const x = ((first + i) * WIDTH) / (n - 1)
      const y = props.height - (Math.min(Math.max(v, 0), max) / max) * props.height
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
})
</script>

<template lang="pug">
svg(
  width="100%"
  :height="height"
  :viewBox="`0 0 ${WIDTH} ${height}`"
  preserveAspectRatio="none"
  aria-hidden="true"
  class="overflow-hidden"
)
  g(:style="scrollStyle")
    path(:d="d" fill="none" :stroke="color" stroke-width="2" vector-effect="non-scaling-stroke")
</template>
