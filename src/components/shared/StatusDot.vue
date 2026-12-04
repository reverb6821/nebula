<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'

export type StatusDotTone = 'running' | 'idle' | 'failed' | 'warning' | 'unknown'

// Pallino di stato: il verde ha un alone (DESIGN.md §4 Services).
// Decorativo: lo stato va sempre ripetuto in testo accanto.
const props = withDefaults(defineProps<{
  tone: StatusDotTone
  size?: 'sm' | 'md'
}>(), { size: 'sm' })

const toneClass = computed(() => ({
  running: 'bg-success shadow-[0_0_0_4px_rgb(126_226_168/0.15)]',
  idle: 'bg-idle',
  failed: 'bg-destructive',
  warning: 'bg-warning',
  unknown: 'bg-idle',
}[props.tone]))
</script>

<template lang="pug">
span(
  :class="cn('inline-block shrink-0 rounded-full', size === 'sm' ? 'size-[7px]' : 'size-2.5', toneClass)"
  aria-hidden="true"
)
</template>
