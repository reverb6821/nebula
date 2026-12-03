<script setup lang="ts">
import { computed } from 'vue'

// Linea senza assi per KPI compatti (es. rete in System health).
const props = withDefaults(defineProps<{
  values: number[]
  max: number
  color: string
  height?: number
  points?: number
}>(), { height: 34 })

const WIDTH = 300

const d = computed(() => {
  const n = props.points ?? props.values.length
  if (props.values.length < 2 || n < 2) return ''
  const offset = Math.max(0, n - props.values.length)
  const max = props.max > 0 ? props.max : 1
  return props.values
    .map((v, i) => {
      const x = ((offset + i) * WIDTH) / (n - 1)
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
)
  path(:d="d" fill="none" :stroke="color" stroke-width="2" vector-effect="non-scaling-stroke")
</template>
