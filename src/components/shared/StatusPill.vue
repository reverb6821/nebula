<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { computed } from 'vue'
import { cn } from '@/lib/utils'

// Badge di stato a pillola (DESIGN.md §2: 11px/700, rounded-full).
// La label e' sempre presente: lo stato non si distingue solo dal colore.
export type StatusPillTone =
  | 'active'
  | 'running'
  | 'inactive'
  | 'exited'
  | 'unknown'
  | 'failed'
  | 'triggered'
  | 'acknowledged'
  | 'resolved'
  | 'info'
  | 'warning'

const props = defineProps<{
  tone: StatusPillTone
  label: string
  class?: HTMLAttributes['class']
}>()

const toneClass = computed(() => ({
  active: 'bg-success/12 text-success',
  running: 'bg-success/12 text-success',
  resolved: 'bg-success/12 text-success',
  inactive: 'bg-white/6 text-[#b4b4c2]',
  exited: 'bg-white/6 text-[#b4b4c2]',
  unknown: 'bg-warning/12 text-warning-text',
  warning: 'bg-warning/12 text-warning-text',
  acknowledged: 'bg-warning/12 text-warning-text',
  failed: 'bg-destructive/15 text-destructive-text',
  triggered: 'bg-destructive/15 text-destructive-text',
  info: 'bg-primary/15 text-primary-text',
}[props.tone]))
</script>

<template lang="pug">
span(:class="cn('inline-flex w-fit shrink-0 items-center rounded-full px-[9px] py-[3px] text-2xs font-bold whitespace-nowrap', toneClass, props.class)") {{ label }}
</template>
