<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'

// Tile riepilogo (DESIGN.md §5 StatTile): label 13px/500, valore 28px/700,
// meta mono. Il tono colora superficie, bordo e label.
export type StatTileTone = 'default' | 'ok' | 'warn' | 'bad'

const props = withDefaults(defineProps<{
  label: string
  value: string | number
  unit?: string
  meta?: string
  tone?: StatTileTone
}>(), { tone: 'default' })

const surface = computed(() => ({
  default: 'border-border bg-card',
  ok: 'border-success/15 bg-success/6',
  warn: 'border-warning/15 bg-warning/7',
  bad: 'border-destructive/18 bg-destructive/8',
}[props.tone]))

const labelClass = computed(() => ({
  default: 'text-muted-foreground',
  ok: 'text-success',
  warn: 'text-warning-text',
  bad: 'text-destructive-text',
}[props.tone]))
</script>

<template lang="pug">
div(:class="cn('flex flex-col gap-1 rounded-xl border px-5 py-[18px]', surface)")
  span(:class="cn('text-13 font-medium', labelClass)") {{ label }}
  span(class="flex items-baseline gap-1")
    span(class="text-stat font-bold tracking-[-0.03em]") {{ value }}
    span(v-if="unit" class="text-15 font-semibold text-muted-foreground") {{ unit }}
  span(v-if="meta" class="truncate font-mono text-xs text-muted-foreground") {{ meta }}
  slot
</template>
