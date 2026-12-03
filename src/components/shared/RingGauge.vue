<script setup lang="ts">
import { computed } from 'vue'

// Anello di avanzamento (DESIGN.md §4 Overview): 92px, tratto 9, cap
// arrotondato, traccia bianco 7%. Il valore e' 0-100.
const props = withDefaults(defineProps<{
  value: number
  color: string
  label: string
  size?: number
  stroke?: number
}>(), { size: 92, stroke: 9 })

const radius = computed(() => props.size / 2 - props.stroke / 2 - 4)
const circumference = computed(() => 2 * Math.PI * radius.value)
const dash = computed(() => {
  const pct = Math.min(100, Math.max(0, Number.isFinite(props.value) ? props.value : 0))
  return `${((circumference.value * pct) / 100).toFixed(1)} ${circumference.value.toFixed(1)}`
})
</script>

<template lang="pug">
svg(
  :width="size"
  :height="size"
  :viewBox="`0 0 ${size} ${size}`"
  role="img"
  :aria-label="label"
  class="shrink-0"
)
  circle(:cx="size / 2" :cy="size / 2" :r="radius" fill="none" stroke="rgb(255 255 255 / 0.07)" :stroke-width="stroke")
  circle(
    v-if="value > 0"
    :cx="size / 2"
    :cy="size / 2"
    :r="radius"
    fill="none"
    :stroke="color"
    :stroke-width="stroke"
    stroke-linecap="round"
    :stroke-dasharray="dash"
    :transform="`rotate(-90 ${size / 2} ${size / 2})`"
  )
</template>
