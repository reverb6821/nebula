<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { CoreBars } from '@/components/shared'
import { useResourcesStore } from '@/modules/dashboard/store'
import { formatBytesDecimal } from '@/modules/dashboard/utils/format'

// Card "Load" di Processes (source/Processes.dc.html): colonnine per core
// a sinistra, Memory e Swap con barre a pillola a destra. I valori vengono
// dallo stesso campionamento della Overview (store resources), che si
// ferma da solo con la finestra nascosta.
const { t } = useI18n()

const resources = useResourcesStore()
const { snapshot } = storeToRefs(resources)

let detach: (() => void) | null = null
onMounted(() => { detach = resources.attachMeters() })
onUnmounted(() => detach?.())

// Core con id 0-based (cpu0, cpu1...), come quelli della Overview.
const cores = computed(() => snapshot.value?.cpuCores ?? [])

function pct(used: number, total: number): number {
  return total > 0 ? Math.min(100, (used / total) * 100) : 0
}

const meters = snapshot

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
        div(class="h-full rounded-full bg-memory transition-[width] duration-700 ease-out" :style="{ width: `${memPct}%` }")
    div(class="flex flex-col gap-1.5")
      div(class="flex justify-between")
        span(class="text-subtle-foreground") {{ t('processes.swap') }}
        span(class="font-mono text-13") {{ formatBytesDecimal(meters?.swapUsedBytes ?? 0) }} / {{ formatBytesDecimal(meters?.swapTotalBytes ?? 0) }}
      div(class="h-2 rounded-full bg-white/6" role="meter" :aria-label="t('processes.swap')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(swapPct)")
        div(class="h-full rounded-full bg-caution transition-[width] duration-700 ease-out" :style="{ width: `${swapPct}%` }")
</template>
