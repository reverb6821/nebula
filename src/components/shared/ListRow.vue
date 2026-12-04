<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { computed } from 'vue'
import { cn } from '@/lib/utils'

// Riga dentro una card (DESIGN.md §5 ListRow, classe .row delle anteprime):
// raggio 16px, padding 12/14, gap 14. Il tono da' superficie e bordo.
export type ListRowTone = 'default' | 'accent' | 'danger' | 'warn' | 'ok'

const props = withDefaults(defineProps<{
  tone?: ListRowTone
  as?: string
  class?: HTMLAttributes['class']
}>(), { tone: 'default', as: 'div' })

const toneClass = computed(() => ({
  default: 'bg-white/2',
  accent: 'border border-primary/20 bg-primary/8',
  danger: 'border border-destructive/15 bg-destructive/8',
  warn: 'border border-warning/15 bg-warning/7',
  ok: 'border border-success/15 bg-success/7',
}[props.tone]))
</script>

<template lang="pug">
component(:is="as" :class="cn('flex flex-wrap items-center gap-3.5 rounded-lg px-3.5 py-3', toneClass, props.class)")
  slot
</template>
