<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { HardDrive, Thermometer, Zap } from '@lucide/vue'
import { AnimatedNumber, CoreBars, FilterPills, RingGauge, SparkLine, TrendChart } from '@/components/shared'
import { NebulaIcon } from '@/components/brand'
import { usePageHeader } from '@/composables/usePageHeader'
import { useAlertsStore } from '@/modules/alerts/store'
import { useAlertMonitorViewer } from '@/modules/alerts/composables/useAlertMonitor'
import { useDaemonsStore } from '@/modules/daemons/store'
import { useDockerStore } from '@/modules/docker/store'
import { useProcessesStore } from '@/modules/process/store'
import { useResourcesStore } from '../store'
import { listFilesystems } from '../composables/useFileSystemApi'
import { formatBytesDecimal, formatPercent, formatRateBinary, formatTemp, formatWatts } from '../utils/format'
import type { FsEntry } from '@/types/resources'
import {
  CHART_POINTS,
  recordCpuSample,
  useCpuHistoryRange,
  type CpuRange,
} from '../composables/useCpuHistoryRange'

const { t } = useI18n()
const { setHeader, clearHeader } = usePageHeader()

const resources = useResourcesStore()
const {
  snapshot, sensors, sensorsUnavailable,
  cpuOverallHistory,
  netRxHistory, netTxHistory, diskReadHistory, diskWriteHistory,
  cpuTempAvg, gpuTempAvg, cpuPowerAvg, gpuPowerAvg,
  netMaxRate, diskMaxRate,
} = storeToRefs(resources)

// La Overview mostra banner e lista alert: monitor a cadenza piena.
useAlertMonitorViewer()
const alertsStore = useAlertsStore()
const { degradedSources } = storeToRefs(alertsStore)

const daemonsStore = useDaemonsStore()
const { daemons, pendingNames } = storeToRefs(daemonsStore)

const dockerStore = useDockerStore()
const { containers, connected: dockerConnected } = storeToRefs(dockerStore)

const processesStore = useProcessesStore()
const { processes } = storeToRefs(processesStore)

const HISTORY_POINTS = 60
const SPARK_POINTS = 40

// ─── File system ────────────────────────────────────────────────────────────

const fsEntries = ref<FsEntry[]>([])

async function fetchFilesystems() {
  try {
    fsEntries.value = await listFilesystems()
  } catch {
    fsEntries.value = []
  }
}

const rootFs = computed(() => fsEntries.value.find((e) => e.mount === '/') ?? fsEntries.value[0] ?? null)
const fsSorted = computed(() => [...fsEntries.value].sort((a, b) => a.mount.localeCompare(b.mount)))

// ─── Lifecycle ──────────────────────────────────────────────────────────────

function refresh() {
  void fetchFilesystems()
  void daemonsStore.fetch()
  if (dockerConnected.value) void dockerStore.refresh()
  else void dockerStore.connect()
}

// "Top processes" legge lo stream dei processi: attivo solo con la vista aperta.
let detachProcesses: (() => void) | null = null

onMounted(() => {
  detachProcesses = processesStore.attachViewer()
  setHeader({
    title: t('overview.title'),
    subtitle: t('overview.subtitle'),
    live: true,
    toolsComponent: null,
    onRefresh: refresh,
  })
  resources.start()
  refresh()
})

onUnmounted(() => {
  detachProcesses?.()
  resources.stop()
  clearHeader()
})

// ─── Helpers ────────────────────────────────────────────────────────────────

// I formatter esistenti restituiscono "valore unita'": il design mostra
// l'unita' separata, piu' piccola e attenuata.
function splitUnit(formatted: string): { value: string; unit: string } {
  const index = formatted.lastIndexOf(' ')
  if (index === -1) {
    const match = formatted.match(/^(.*?)(%?)$/)
    return { value: match?.[1] ?? formatted, unit: match?.[2] ?? '' }
  }
  return { value: formatted.slice(0, index), unit: formatted.slice(index + 1) }
}

function percentParts(value: number) {
  return splitUnit(formatPercent(value))
}

// ─── KPI ────────────────────────────────────────────────────────────────────

const cpuPercent = computed(() => snapshot.value?.cpuOverallPercent ?? 0)
const memPercent = computed(() => snapshot.value?.memUsedPercent ?? 0)
const cores = computed(() => snapshot.value?.cpuCores ?? [])

const netTotalRate = computed(() => (snapshot.value?.netRxRate ?? 0) + (snapshot.value?.netTxRate ?? 0))
const netTotalHistory = computed(() => netRxHistory.value.map((rx, i) => rx + (netTxHistory.value[i] ?? 0)))
// Array stabile tra un campione e l'altro: uno nuovo a ogni render
// (`.slice()` nel template) farebbe ripartire lo scorrimento di SparkLine.
const netSparkValues = computed(() => netTotalHistory.value.slice(-SPARK_POINTS))
// Scala della sparkline: arrotondata alla potenza di 2 superiore, cosi'
// non cambia a ogni picco che entra o esce dalla finestra (SparkLine fa
// scorrere il cambio di scala).
const netSparkMax = computed(() =>
  2 ** Math.ceil(Math.log2(Math.max(1024, ...netSparkValues.value) * 1.2)),
)

const diskPercent = computed(() => rootFs.value?.usedPercent ?? 0)

// Pillola gialla in System health: solo se una sorgente e' degradata.
const degradedLabel = computed(() => degradedSources.value.length === 0
  ? null
  : t('overview.degradedPill', {
      sources: degradedSources.value.map((s) => t(`overview.sourcesShort.${s.source}`)).join(', '),
    }))

// ─── Processor: 1m / 5m / 15m ───────────────────────────────────────────────

const cpuRange = ref<CpuRange>('1m')
const { values: cpuRangeValues } = useCpuHistoryRange(cpuRange)
const cpuRangeItems = computed(() => (['1m', '5m', '15m'] as const).map((value) => ({ value, label: value })))

watch(() => snapshot.value?.cpuOverallPercent, (value) => {
  if (value !== undefined) recordCpuSample(value)
})

// ─── Memory & swap ──────────────────────────────────────────────────────────

const memBreakdown = computed(() => {
  const s = snapshot.value
  if (!s || s.memTotalBytes <= 0) return null
  const used = s.memUsedBytes
  const cache = s.memCacheBytes
  const free = Math.max(0, s.memTotalBytes - used - cache)
  const pct = (v: number) => (v / s.memTotalBytes) * 100
  return { used, cache, free, usedPct: pct(used), cachePct: pct(cache) }
})

// ─── Grafici ────────────────────────────────────────────────────────────────

// Prima del primo campione dell'intervallo scelto si usa la storia
// dello store (ultimo minuto), cosi' il grafico non parte vuoto.
const cpuChartValues = computed(() => cpuRangeValues.value.length >= 2 ? cpuRangeValues.value : cpuOverallHistory.value)
const cpuSeries = computed(() => [{
  id: 'cpu', values: cpuChartValues.value, color: 'var(--primary-text)', area: true, fill: 'var(--primary)', fillOpacity: 0.3,
}])
const netSeries = computed(() => [
  { id: 'rx', values: netRxHistory.value, color: 'var(--success)' },
  { id: 'tx', values: netTxHistory.value, color: 'var(--caution)', dashed: true },
])
const diskSeries = computed(() => [
  { id: 'read', values: diskReadHistory.value, color: 'var(--primary-text)' },
  { id: 'write', values: diskWriteHistory.value, color: 'var(--caution)', dashed: true },
])

// ─── Liste ──────────────────────────────────────────────────────────────────

const topProcesses = computed(() =>
  [...processes.value].sort((a, b) => b.cpuPercent - a.cpuPercent).slice(0, 5),
)
// Barra sottile relativa al processo piu' carico (come l'anteprima).
const topCpuMax = computed(() => Math.max(1, ...topProcesses.value.map((p) => p.cpuPercent)))

const overviewContainers = computed(() =>
  [...containers.value]
    .sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running'))
    .slice(0, 5),
)

const failedUnits = computed(() => daemons.value.filter((d) => d.status === 'failed'))


const attentionCount = computed(() => failedUnits.value.length + degradedSources.value.length)

function fsTone(percent: number): string {
  return percent > 70 ? 'bg-caution' : 'bg-primary-text'
}
</script>


<template lang="pug">
//- Overview "Modern" (design/nebula-handoff/source/Main.dc.html)
div(class="grid grid-cols-[repeat(auto-fit,minmax(min(340px,100%),1fr))] gap-2.5 pb-2.5")

  //- System health
  section(
    :aria-label="t('overview.systemHealth')"
    class="col-span-full flex flex-col gap-[22px] rounded-xl border border-border bg-card px-[26px] py-6"
  )
    div(class="flex flex-wrap items-center gap-3")
      h2(class="flex-1 text-15 font-semibold") {{ t('overview.systemHealth') }}
      RouterLink(
        v-if="degradedLabel"
        to="/alerts"
        class="inline-flex min-h-[34px] items-center gap-2 rounded-full bg-warning/12 px-3 text-13 font-semibold text-warning-text hover:bg-warning/18"
      )
        NebulaIcon(name="warning" :size="15")
        | {{ degradedLabel }}
    div(class="flex flex-wrap gap-7")
      div(class="flex min-w-0 flex-[1_1_220px] items-center gap-[18px]")
        RingGauge(:value="cpuPercent" color="var(--primary-text)" :label="t('overview.ringLabel', { name: t('overview.processor'), value: formatPercent(cpuPercent) })")
        div(class="flex min-w-0 flex-col gap-0.5")
          span(class="text-13 font-medium text-muted-foreground") {{ t('overview.processor') }}
          span(class="flex items-baseline gap-1")
            AnimatedNumber(:value="cpuPercent" v-slot="{ value }")
              span(class="text-kpi font-bold tracking-[-0.03em] tabular-nums") {{ percentParts(value).value }}
            span(class="text-15 font-semibold text-muted-foreground") %
          span(v-if="cores.length" class="font-mono text-xs text-muted-foreground") {{ t('overview.threads', { n: cores.length }) }}
      div(class="flex min-w-0 flex-[1_1_220px] items-center gap-[18px]")
        RingGauge(:value="memPercent" color="var(--memory)" :label="t('overview.ringLabel', { name: t('overview.memory'), value: formatPercent(memPercent) })")
        div(class="flex min-w-0 flex-col gap-0.5")
          span(class="text-13 font-medium text-muted-foreground") {{ t('overview.memory') }}
          span(class="flex items-baseline gap-1")
            AnimatedNumber(:value="memPercent" v-slot="{ value }")
              span(class="text-kpi font-bold tracking-[-0.03em] tabular-nums") {{ percentParts(value).value }}
            span(class="text-15 font-semibold text-muted-foreground") %
          span(v-if="snapshot" class="font-mono text-xs text-muted-foreground") {{ formatBytesDecimal(snapshot.memUsedBytes) }} / {{ formatBytesDecimal(snapshot.memTotalBytes) }}
      div(class="flex min-w-0 flex-[1_1_220px] items-center gap-[18px]")
        RingGauge(:value="diskPercent" color="var(--caution)" :label="t('overview.ringLabel', { name: `${t('overview.disk')} ${rootFs?.mount ?? '/'}`, value: `${Math.round(diskPercent)}%` })")
        div(class="flex min-w-0 flex-col gap-0.5")
          span(class="text-13 font-medium text-muted-foreground")
            | {{ t('overview.disk') }}
            |
            span(class="font-mono") {{ rootFs?.mount ?? '/' }}
          span(class="flex items-baseline gap-1")
            AnimatedNumber(v-if="rootFs" :value="diskPercent" v-slot="{ value }")
              span(class="text-kpi font-bold tracking-[-0.03em] tabular-nums") {{ Math.round(value) }}
            span(v-else class="text-kpi font-bold tracking-[-0.03em]") –
            span(class="text-15 font-semibold text-muted-foreground") %
          span(v-if="rootFs" class="font-mono text-xs text-muted-foreground") {{ t('overview.free', { value: formatBytesDecimal(rootFs.availBytes) }) }}
      div(class="flex min-w-0 flex-[1_1_220px] flex-col justify-center gap-1.5")
        span(class="text-13 font-medium text-muted-foreground") {{ t('overview.network') }}
        span(class="flex items-baseline gap-1")
          AnimatedNumber(:value="netTotalRate" v-slot="{ value }")
            span(class="text-kpi font-bold tracking-[-0.03em] tabular-nums") {{ splitUnit(formatRateBinary(value)).value }}
            span(class="text-15 font-semibold text-muted-foreground") {{ splitUnit(formatRateBinary(value)).unit }}
        SparkLine(:values="netSparkValues" :max="netSparkMax" :points="SPARK_POINTS" color="var(--success)")

  //- Processor (2 colonne)
  section(
    :aria-label="t('overview.processor')"
    class="flex flex-col gap-[18px] rounded-xl border border-border bg-card px-6 py-[22px] min-[1100px]:col-span-2"
  )
    div(class="flex flex-wrap items-center gap-3")
      h2(class="flex-1 text-15 font-semibold") {{ t('overview.processor') }}
      FilterPills(v-model="cpuRange" :items="cpuRangeItems" :label="t('overview.timeRange')")
    div(class="relative h-[180px]")
      TrendChart(
        :series="cpuSeries"
        :max="100"
        :height="180"
        :points="cpuRangeValues.length >= 2 ? CHART_POINTS : HISTORY_POINTS"
        :grid="4"
        :label="t('overview.cpuChartLabel', { range: cpuRange, value: formatPercent(cpuPercent) })"
      )
      span(class="absolute top-0 right-0 font-mono text-2xs text-[#6e6e80]" aria-hidden="true") 100%
      span(class="absolute top-[82px] right-0 font-mono text-2xs text-[#6e6e80]" aria-hidden="true") 50%
    div(v-if="cores.length" class="flex flex-col gap-2")
      span(class="text-xs font-medium text-muted-foreground") {{ t('overview.perCore') }}
      CoreBars(:cores="cores")

  //- Needs attention
  section(
    :aria-label="t('overview.needsAttention')"
    class="flex flex-col gap-2.5 rounded-xl border border-border bg-card px-6 py-[22px]"
  )
    div(class="mb-1 flex items-center gap-3")
      h2(class="flex-1 text-15 font-semibold") {{ t('overview.needsAttention') }}
      span(
        v-if="attentionCount > 0"
        class="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-destructive px-2 text-xs font-extrabold text-destructive-foreground"
      ) {{ attentionCount }}
    p(v-if="attentionCount === 0" class="text-13 text-muted-foreground") {{ t('overview.nothingToReview') }}
    div(
      v-for="unit in failedUnits"
      :key="unit.name"
      class="flex items-center gap-3 rounded-lg border border-destructive/15 bg-destructive/8 py-3 pr-2 pl-3.5"
    )
      NebulaIcon(name="error" :size="18" class="text-destructive-icon")
      span(class="flex min-w-0 flex-1 flex-col")
        span(class="truncate font-mono text-13 font-semibold") {{ unit.name }}
        span(class="text-xs text-[#c9a7a2]") {{ t('overview.unitFailed') }}
      button(
        type="button"
        class="inline-flex size-10 items-center justify-center rounded-md text-subtle-foreground hover:bg-white/7 hover:text-white disabled:opacity-50"
        :disabled="pendingNames.has(unit.name)"
        :aria-label="t('overview.restartUnit', { name: unit.name })"
        @click="daemonsStore.restart(unit.name)"
      )
        NebulaIcon(name="restart" :size="16")
    div(
      v-for="source in degradedSources"
      :key="`${source.category}:${source.source}`"
      class="flex items-center gap-3 rounded-lg border border-warning/15 bg-warning/7 px-3.5 py-3"
    )
      NebulaIcon(name="warning" :size="18" class="text-warning-text")
      span(class="flex min-w-0 flex-1 flex-col")
        span(class="truncate font-semibold") {{ t(`overview.sources.${source.source}`) }}
        span(class="text-xs text-[#c9c2a0]") {{ t('overview.notReporting') }}

  //- Memory
  section(
    :aria-label="t('overview.memory')"
    class="flex flex-col gap-[18px] rounded-xl border border-border bg-card px-6 py-[22px]"
  )
    h2(class="text-15 font-semibold") {{ t('overview.memory') }}
    div(class="flex h-3 gap-[3px] overflow-hidden rounded-full" aria-hidden="true")
      div(class="rounded-full bg-memory transition-[width] duration-700 ease-out" :style="{ width: `${memBreakdown?.usedPct ?? 0}%` }")
      div(class="rounded-full bg-memory/25 transition-[width] duration-700 ease-out" :style="{ width: `${memBreakdown?.cachePct ?? 0}%` }")
      div(class="flex-1 rounded-full bg-white/7")
    div(class="flex flex-col gap-3")
      div(class="flex items-center gap-2.5")
        span(class="size-2.5 rounded-[4px] bg-memory" aria-hidden="true")
        span(class="flex-1 text-subtle-foreground") {{ t('overview.inUse') }}
        span(class="font-mono") {{ formatBytesDecimal(memBreakdown?.used ?? 0) }}
      div(class="flex items-center gap-2.5")
        span(class="size-2.5 rounded-[4px] bg-memory/25" aria-hidden="true")
        span(class="flex-1 text-subtle-foreground") {{ t('overview.cacheBuffers') }}
        span(class="font-mono") {{ formatBytesDecimal(memBreakdown?.cache ?? 0) }}
      div(class="flex items-center gap-2.5")
        span(class="size-2.5 rounded-[4px] bg-white/12" aria-hidden="true")
        span(class="flex-1 text-subtle-foreground") {{ t('overview.freeLabel') }}
        span(class="font-mono") {{ formatBytesDecimal(memBreakdown?.free ?? 0) }}
    div(class="mt-auto flex items-center gap-3 rounded-lg bg-muted px-4 py-3.5")
      span(class="flex flex-1 flex-col gap-0.5")
        span(class="font-semibold") {{ t('overview.swap') }}
        span(class="text-xs text-muted-foreground")
          | {{ (snapshot?.swapUsedBytes ?? 0) > 0 ? t('overview.swapInUse', { value: formatPercent(snapshot?.swapUsedPercent ?? 0) }) : t('overview.swapNotInUse') }}
      span(class="font-mono text-[#b4b4c2]") {{ formatBytesDecimal(snapshot?.swapUsedBytes ?? 0) }} / {{ formatBytesDecimal(snapshot?.swapTotalBytes ?? 0) }}

  //- Network
  section(
    :aria-label="t('overview.network')"
    class="flex flex-col gap-3.5 rounded-xl border border-border bg-card px-6 py-[22px]"
  )
    div(class="flex items-center gap-3")
      h2(class="flex-1 text-15 font-semibold") {{ t('overview.network') }}
      span(class="font-mono text-xs text-muted-foreground") {{ t('overview.scale', { value: formatRateBinary(netMaxRate) }) }}
    TrendChart(:series="netSeries" :max="netMaxRate" :height="110" :points="HISTORY_POINTS" :label="t('overview.netChartLabel')")
    div(class="flex gap-2.5")
      div(class="flex flex-1 flex-col gap-0.5 rounded-[14px] bg-muted px-3.5 py-3")
        span(class="flex items-center gap-1.5 text-xs text-muted-foreground")
          span(class="h-[3px] w-2 rounded-[2px] bg-success" aria-hidden="true")
          | {{ t('overview.download') }}
        span(class="font-mono font-semibold") {{ formatRateBinary(snapshot?.netRxRate ?? 0) }}
      div(class="flex flex-1 flex-col gap-0.5 rounded-[14px] bg-muted px-3.5 py-3")
        span(class="flex items-center gap-1.5 text-xs text-muted-foreground")
          span(class="h-[3px] w-2 rounded-[2px] bg-caution" aria-hidden="true")
          | {{ t('overview.upload') }}
        span(class="font-mono font-semibold") {{ formatRateBinary(snapshot?.netTxRate ?? 0) }}

  //- Disk activity
  section(
    :aria-label="t('overview.diskActivity')"
    class="flex flex-col gap-3.5 rounded-xl border border-border bg-card px-6 py-[22px]"
  )
    div(class="flex items-center gap-3")
      h2(class="flex-1 text-15 font-semibold") {{ t('overview.diskActivity') }}
      span(class="font-mono text-xs text-muted-foreground") {{ t('overview.scale', { value: formatRateBinary(diskMaxRate) }) }}
    TrendChart(:series="diskSeries" :max="diskMaxRate" :height="110" :points="HISTORY_POINTS" :label="t('overview.diskChartLabel')")
    div(class="flex gap-2.5")
      div(class="flex flex-1 flex-col gap-0.5 rounded-[14px] bg-muted px-3.5 py-3")
        span(class="flex items-center gap-1.5 text-xs text-muted-foreground")
          span(class="h-[3px] w-2 rounded-[2px] bg-primary-text" aria-hidden="true")
          | {{ t('overview.read') }}
        span(class="font-mono font-semibold") {{ formatRateBinary(snapshot?.diskReadRate ?? 0) }}
      div(class="flex flex-1 flex-col gap-0.5 rounded-[14px] bg-muted px-3.5 py-3")
        span(class="flex items-center gap-1.5 text-xs text-muted-foreground")
          span(class="h-[3px] w-2 rounded-[2px] bg-caution" aria-hidden="true")
          | {{ t('overview.write') }}
        span(class="font-mono font-semibold") {{ formatRateBinary(snapshot?.diskWriteRate ?? 0) }}

  //- Top processes (2 colonne)
  section(
    :aria-label="t('overview.topProcesses')"
    class="flex flex-col gap-1.5 rounded-xl border border-border bg-card px-6 py-[22px] min-[1100px]:col-span-2"
  )
    div(class="mb-2 flex items-center gap-3")
      h2(class="flex-1 text-15 font-semibold") {{ t('overview.topProcesses') }}
      RouterLink(to="/processes" class="text-13 font-semibold text-primary-text hover:text-white") {{ t('overview.viewAll') }}
    p(v-if="topProcesses.length === 0" class="text-13 text-muted-foreground") {{ t('overview.noProcesses') }}
    div(v-for="p in topProcesses" :key="p.pid" class="flex flex-col gap-1.5 py-2")
      div(class="flex items-center gap-2.5")
        span(class="min-w-0 flex-1 truncate font-medium") {{ p.name }}
        span(class="font-mono text-xs text-muted-foreground") {{ p.pid }}
        span(class="w-[52px] text-right font-mono font-semibold") {{ formatPercent(p.cpuPercent) }}
      div(class="h-1 rounded-full bg-white/5" aria-hidden="true")
        div(class="h-full rounded-full bg-primary-text transition-[width] duration-700 ease-out" :style="{ width: `${(p.cpuPercent / topCpuMax) * 100}%` }")

  //- Containers
  section(
    :aria-label="t('overview.containers')"
    class="flex flex-col gap-2.5 rounded-xl border border-border bg-card px-6 py-[22px]"
  )
    div(class="mb-1 flex items-center gap-3")
      h2(class="flex-1 text-15 font-semibold") {{ t('overview.containers') }}
      RouterLink(to="/containers" class="text-13 font-semibold text-primary-text hover:text-white") {{ t('overview.open') }}
    p(v-if="!dockerConnected" class="text-13 text-muted-foreground") {{ t('overview.dockerUnavailable') }}
    p(v-else-if="overviewContainers.length === 0" class="text-13 text-muted-foreground") {{ t('overview.noContainers') }}
    div(
      v-for="c in overviewContainers"
      :key="c.id"
      class="flex items-center gap-3 rounded-lg px-3.5 py-3"
      :class="c.status === 'running' ? 'border border-success/15 bg-success/7' : 'bg-muted'"
    )
      span(
        class="inline-flex size-9 shrink-0 items-center justify-center rounded-[11px]"
        :class="c.status === 'running' ? 'bg-success/15 text-success' : 'bg-white/6 text-muted-foreground'"
      )
        NebulaIcon(name="containers" :size="18")
      span(class="flex min-w-0 flex-1 flex-col")
        span(class="truncate font-semibold") {{ c.name }}
        span(class="truncate font-mono text-xs text-muted-foreground") {{ c.image }}
      span(v-if="c.status === 'running'" class="text-xs font-bold text-success") {{ t('overview.containerStatus.running') }}
      button(
        v-else
        type="button"
        class="inline-flex size-10 items-center justify-center rounded-md text-success hover:bg-white/7 disabled:opacity-50"
        :disabled="dockerStore.pendingIds.has(c.id)"
        :aria-label="t('overview.startContainer', { name: c.name })"
        @click="dockerStore.start(c.id)"
      )
        NebulaIcon(name="start" :size="16")

  //- Sensori e file system: dati esistenti, non presenti nell'anteprima
  section(
    :aria-label="t('overview.sensors')"
    class="flex flex-col gap-2.5 rounded-xl border border-border bg-card px-6 py-[22px]"
  )
    h2(class="mb-1 text-15 font-semibold") {{ t('overview.sensors') }}
    i18n-t(
      v-if="sensorsUnavailable"
      keypath="dashboard.sensorsUnavailable"
      tag="p"
      class="text-13 text-muted-foreground"
    )
      template(#lmSensors)
        code(class="font-mono text-foreground") lm-sensors
      template(#nvidiaSmi)
        code(class="font-mono text-foreground") nvidia-smi
    template(v-else)
      div(class="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3")
        Thermometer(class="size-[18px] text-muted-foreground" :stroke-width="1.5" aria-hidden="true")
        span(class="flex-1") {{ t('dashboard.cpu') }}
        span(class="font-mono") {{ formatTemp(sensors.cpuTempC) }}
        span(class="font-mono text-xs text-muted-foreground") {{ t('dashboard.avg60s', { value: formatTemp(cpuTempAvg) }) }}
      div(class="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3")
        Thermometer(class="size-[18px] text-muted-foreground" :stroke-width="1.5" aria-hidden="true")
        span(class="flex-1") {{ t('dashboard.gpu') }}
        span(class="font-mono") {{ formatTemp(sensors.gpuTempC) }}
        span(class="font-mono text-xs text-muted-foreground") {{ t('dashboard.avg60s', { value: formatTemp(gpuTempAvg) }) }}
      div(class="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3")
        Zap(class="size-[18px] text-muted-foreground" :stroke-width="1.5" aria-hidden="true")
        span(class="flex-1") {{ t('dashboard.cpu') }}
        span(class="font-mono") {{ formatWatts(sensors.cpuPowerW) }}
        span(class="font-mono text-xs text-muted-foreground") {{ t('dashboard.avg60s', { value: formatWatts(cpuPowerAvg) }) }}
      div(class="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3")
        Zap(class="size-[18px] text-muted-foreground" :stroke-width="1.5" aria-hidden="true")
        span(class="flex-1") {{ t('dashboard.gpu') }}
        span(class="font-mono") {{ formatWatts(sensors.gpuPowerW) }}
        span(class="font-mono text-xs text-muted-foreground") {{ t('dashboard.avg60s', { value: formatWatts(gpuPowerAvg) }) }}

  section(
    :aria-label="t('overview.storage')"
    class="flex flex-col gap-2.5 rounded-xl border border-border bg-card px-6 py-[22px] min-[1100px]:col-span-2"
  )
    h2(class="mb-1 text-15 font-semibold") {{ t('overview.storage') }}
    p(v-if="fsSorted.length === 0" class="text-13 text-muted-foreground") {{ t('dashboard.fsEmpty') }}
    div(v-for="fs in fsSorted" :key="fs.mount" class="flex items-center gap-3 rounded-lg bg-muted px-3.5 py-3")
      HardDrive(class="size-[18px] shrink-0 text-muted-foreground" :stroke-width="1.5" aria-hidden="true")
      span(class="flex min-w-0 flex-1 flex-col")
        span(class="truncate font-mono text-13 font-semibold") {{ fs.mount }}
        span(class="truncate text-xs text-muted-foreground") {{ t('overview.fsUsage', { used: formatBytesDecimal(fs.usedBytes), total: formatBytesDecimal(fs.totalBytes), fsType: fs.fsType }) }}
      div(class="flex w-36 items-center gap-2.5")
        div(class="h-1.5 flex-1 overflow-hidden rounded-full bg-white/7" role="meter" :aria-label="fs.mount" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(fs.usedPercent)")
          div(class="h-full rounded-full transition-[width,background-color] duration-700 ease-out" :class="fsTone(fs.usedPercent)" :style="{ width: `${Math.min(100, fs.usedPercent)}%` }")
        span(class="w-10 text-right font-mono text-xs" :class="fs.usedPercent > 70 ? 'text-caution' : 'text-muted-foreground'") {{ Math.round(fs.usedPercent) }}%
</template>
