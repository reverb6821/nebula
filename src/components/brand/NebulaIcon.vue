<script setup lang="ts">
import { computed } from 'vue'
import { nebulaIcons, type NebulaIconName } from './icons'

// Icone UI di Nebula (griglia 16px, tratto 1.5, currentColor).
// Il markup viene solo da icons.ts (costanti generate), mai da dati.
const props = withDefaults(defineProps<{
  name: NebulaIconName
  size?: number | string
  label?: string
}>(), { size: 16 })

const body = computed(() => nebulaIcons[props.name])
</script>

<template lang="pug">
svg(
  :width="size"
  :height="size"
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width="1.5"
  stroke-linecap="round"
  stroke-linejoin="round"
  :role="label ? 'img' : undefined"
  :aria-label="label"
  :aria-hidden="label ? undefined : 'true'"
  class="shrink-0"
  v-html="body"
)
</template>
