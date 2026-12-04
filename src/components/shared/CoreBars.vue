<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

// Colonnine per core (DESIGN.md §4): 44px, rounded-[10px], riempimento
// proporzionale, ambra sopra il 15%, valore mono sotto.
const props = withDefaults(defineProps<{
  cores: { id: number; percent: number }[]
  // Altezza colonnina in px: 44 in Overview, 52 in Processes
  height?: number
}>(), { height: 44 })

const { t } = useI18n()

const HIGH_PERCENT = 15
const MIN_FILL = 8

// Al massimo 12 colonne per riga: con piu' core si va a capo.
const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${Math.max(1, Math.min(props.cores.length, 12))}, minmax(0, 1fr))`,
}))

function fill(percent: number): string {
  return `${Math.max(MIN_FILL, Math.min(100, percent))}%`
}
</script>

<template lang="pug">
div(class="grid gap-1.5" :style="gridStyle")
  div(
    v-for="core in cores"
    :key="core.id"
    class="flex flex-col items-center gap-1.5"
    :title="t('overview.coreTitle', { n: core.id + 1, value: core.percent.toFixed(1) })"
  )
    div(
      class="flex w-full items-end overflow-hidden rounded-[10px] bg-white/4"
      :style="{ height: `${height}px` }"
      aria-hidden="true"
    )
      div(
        class="w-full rounded-t-[4px] transition-[height,background-color] duration-700 ease-out"
        :class="core.percent > HIGH_PERCENT ? 'bg-caution' : 'bg-primary-text'"
        :style="{ height: fill(core.percent) }"
      )
    span(class="font-mono text-2xs text-[#b4b4c2]")
      span(class="sr-only") {{ t('overview.core', { n: core.id + 1 }) }}
      | {{ Math.round(core.percent) }}%
</template>
