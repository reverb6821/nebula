<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { CoreBars } from '@/components/shared'
import { formatBytesDecimal } from '@/modules/dashboard/utils/format'
import { createSystemMetersSampler } from '../composables/useSystemMeters'
import type { SystemMeters } from '../composables/useSystemMeters'

// Card "Load" di Processes (source/Processes.dc.html): colonnine per core
// a sinistra, Memory e Swap con barre a pillola a destra.
const { t } = useI18n()

const meters = ref<SystemMeters | null>(null)
const sample = createSystemMetersSampler()

async function tick() {
  const result = await sample()
  if (result) meters.value = result
}

const { pause, resume } = useIntervalFn(tick, 1000, { immediate: false })

onMounted(() => { tick(); resume() })
onUnmounted(pause)

// Finestra nascosta o ridotta a icona: nessun campione finche' non torna visibile.
const visibility = useDocumentVisibility()
watch(visibility, (state) => {
  if (state === 'hidden') pause()
  else { tick(); resume() }
})

// Core con id 0-based (cpu0, cpu1...), come quelli della Overview.
const cores = computed(() => meters.value?.cores ?? [])

function pct(used: number, total: number): number {
  return total > 0 ? Math.min(100, (used / total) * 100) : 0
}

const memPct = computed(() => pct(meters.value?.memUsedBytes ?? 0, meters.value?.memTotalBytes ?? 0))
const swapPct = computed(() => pct(meters.value?.swapUsedBytes ?? 0, meters.value?.swapTotalBytes ?? 0))
</script>

<template lang="pug">
section(
  :aria-label="t('processes.systemLoad')"
  class="flex flex-wrap items-end gap-7 rounded-xl border border-border bg-card px-6 py-5"
)
  div(class="flex min-w-0 flex-[3_1_480px] flex-col gap-2.5")
    span(class="text-13 font-medium text-muted-foreground") {{ t('processes.cores') }}
    CoreBars(:cores="cores" :height="52")
  div(class="flex min-w-0 flex-[1_1_260px] flex-col gap-3.5")
    div(class="flex flex-col gap-1.5")
      div(class="flex justify-between")
        span(class="text-subtle-foreground") {{ t('processes.memory') }}
        span(class="font-mono text-13") {{ formatBytesDecimal(meters?.memUsedBytes ?? 0) }} / {{ formatBytesDecimal(meters?.memTotalBytes ?? 0) }}
      div(class="h-2 rounded-full bg-white/6" role="meter" :aria-label="t('processes.memory')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(memPct)")
        div(class="h-full rounded-full bg-memory" :style="{ width: `${memPct}%` }")
    div(class="flex flex-col gap-1.5")
      div(class="flex justify-between")
        span(class="text-subtle-foreground") {{ t('processes.swap') }}
        span(class="font-mono text-13") {{ formatBytesDecimal(meters?.swapUsedBytes ?? 0) }} / {{ formatBytesDecimal(meters?.swapTotalBytes ?? 0) }}
      div(class="h-2 rounded-full bg-white/6" role="meter" :aria-label="t('processes.swap')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(swapPct)")
        div(class="h-full rounded-full bg-caution" :style="{ width: `${swapPct}%` }")
</template>
