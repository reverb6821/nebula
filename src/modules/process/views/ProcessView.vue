<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { ChevronDown } from '@lucide/vue'
import { Switch } from '@/components/ui/switch'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ConfirmDialog, FilterPills, FloatingActionBar, SearchField, SharedAlert } from '@/components/shared'
import type { FilterPill } from '@/components/shared/FilterPills.vue'
import { usePageHeader } from '@/composables/usePageHeader'
import type { ProcessStatus } from '@/types/process'
import { useProcessesStore } from '../store'
import ProcessMeters from '../components/ProcessMeters.vue'
import ProcessDataTable from '../components/ProcessDataTable.vue'
import ProcessPagination from '../components/ProcessPagination.vue'
import { createProcessColumns } from '../utils/processColumns'

type ProcessFilter = 'all' | ProcessStatus

const { t } = useI18n()
const store = useProcessesStore()
const {
  processes, filtered, paginated, loading, error, sortKey, sortDir, pendingPids, stats,
  page, pageSize, totalPages, selectedPid, search, statusFilter, autoRefresh,
} = storeToRefs(store)

const { setHeader, clearHeader } = usePageHeader()

const columns = computed(() => createProcessColumns(sortKey.value, sortDir.value, store.setSort))

const subtitle = computed(() => t('processes.headerSubtitle', { total: stats.value.total, running: stats.value.running }))

function syncHeader() {
  setHeader({
    title: t('processes.title'),
    subtitle: subtitle.value,
    live: autoRefresh.value,
    toolsComponent: null,
    onRefresh: () => store.fetch(),
    refreshLoading: loading.value,
  })
}

// Lo stream dei processi resta attivo solo mentre la vista e' aperta.
let detachViewer: (() => void) | null = null

onMounted(() => {
  syncHeader()
  void store.fetch()
  detachViewer = store.attachViewer()
})
watch([subtitle, loading, autoRefresh], syncHeader)
onUnmounted(() => {
  detachViewer?.()
  clearHeader()
})

// ─── Filtri ─────────────────────────────────────────────────────────────────

function countStatus(status: ProcessStatus) {
  return processes.value.filter((p) => p.status === status).length
}

const chips = computed<FilterPill<ProcessFilter>[]>(() => [
  { value: 'all', label: t('processes.filterAll'), count: stats.value.total },
  { value: 'R', label: t('processes.filterRunning'), count: stats.value.running },
  { value: 'S', label: t('processes.filterSleeping'), count: countStatus('S') },
  { value: 'D', label: t('processes.filterDiskWait'), count: countStatus('D') },
  { value: 'Z', label: t('processes.filterZombie'), count: countStatus('Z'), tone: 'destructive' },
])

const activeFilter = computed<ProcessFilter>(() =>
  statusFilter.value.length === 1 ? statusFilter.value[0]! : 'all',
)

function setFilter(value: ProcessFilter | ProcessFilter[]) {
  const next = Array.isArray(value) ? value[0] ?? 'all' : value
  store.setStatusFilter(next === 'all' ? [] : [next])
}

// ─── Selezione e azioni ─────────────────────────────────────────────────────

const selected = computed(() => processes.value.find((p) => p.pid === selectedPid.value) ?? null)
const selectedPending = computed(() => selected.value !== null && pendingPids.value.has(selected.value.pid))

type ConfirmKind = 'terminate' | 'kill'
const confirmKind = ref<ConfirmKind | null>(null)
const confirmOpen = computed({
  get: () => confirmKind.value !== null,
  set: (open: boolean) => { if (!open) confirmKind.value = null },
})

const confirmTitle = computed(() => {
  if (!selected.value || !confirmKind.value) return ''
  return confirmKind.value === 'kill'
    ? t('processes.confirmKillTitle', { name: selected.value.name })
    : t('processes.confirmEndTitle', { name: selected.value.name })
})

const confirmDescription = computed(() => {
  if (!selected.value || !confirmKind.value) return ''
  return confirmKind.value === 'kill'
    ? t('processes.confirmKillDescription', { pid: selected.value.pid })
    : t('processes.confirmEndDescription', { pid: selected.value.pid })
})

async function runConfirmed() {
  const process = selected.value
  const kind = confirmKind.value
  confirmKind.value = null
  if (!process || !kind) return
  try {
    if (kind === 'kill') await store.kill(process.pid)
    else await store.terminate(process.pid)
  } catch (e) {
    store.setError(e instanceof Error ? e.message : String(e))
  }
}

async function changePriority(delta: number) {
  if (!selected.value) return
  try {
    await store.niceStep(selected.value.pid, delta)
  } catch (e) {
    store.setError(e instanceof Error ? e.message : String(e))
  }
}
</script>

<template lang="pug">
//- Processes "Modern" (design/nebula-handoff/source/Processes.dc.html)
div(class="flex flex-col gap-2.5 pb-2.5")
  ProcessMeters

  div(class="flex flex-wrap items-center gap-2.5")
    SearchField(
      v-model="search"
      class="flex-[1_1_280px]"
      :label="t('processes.searchLabel')"
      :placeholder="t('processes.filterPlaceholder')"
    )
    FilterPills(
      :items="chips"
      :model-value="activeFilter"
      :label="t('processes.filterLabel')"
      @update:model-value="setFilter"
    )
    label(class="flex min-h-10 items-center gap-2.5 text-xs text-muted-foreground")
      | {{ t('processes.liveUpdates') }}
      Switch(v-model="autoRefresh" :aria-label="t('processes.liveUpdates')")

  SharedAlert(v-if="error" variant="destructive" :title="t('common.error')" :description="error")

  section(:aria-label="t('processes.listLabel')" class="flex flex-col overflow-hidden rounded-xl border border-border bg-card")
    div(v-if="loading && processes.length === 0" class="flex flex-col gap-1 p-3.5" aria-hidden="true")
      div(v-for="i in 12" :key="i" class="h-9 animate-pulse rounded-md bg-white/2")
    div(v-else class="overflow-x-auto")
      ProcessDataTable(
        :columns="columns"
        :data="paginated"
        :selected-pid="selectedPid"
        :pending-pids="pendingPids"
        :sort-key="sortKey"
        :sort-dir="sortDir"
        @select="store.select($event)"
      )
    ProcessPagination(
      v-if="filtered.length > 0"
      :page="page"
      :page-size="pageSize"
      :total="filtered.length"
      :total-pages="totalPages"
      @update:page="store.setPage($event)"
      @update:page-size="store.setPageSize($event)"
    )

  //- Barra azioni flottante sulla riga selezionata
  FloatingActionBar(v-if="selected" :label="t('processes.actionsLabel')")
    span(class="mr-1.5 text-13 text-subtle-foreground")
      strong(class="mr-1.5 text-white") {{ selected.name }}
      span(class="font-mono text-muted-foreground") PID {{ selected.pid }}
    DropdownMenu
      DropdownMenuTrigger(as-child)
        button(
          type="button"
          class="inline-flex min-h-9 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-semibold hover:bg-white/12 disabled:opacity-50"
          :disabled="selectedPending"
        )
          | {{ t('processes.priority') }}
          ChevronDown(class="size-4" :stroke-width="1.5" aria-hidden="true")
      DropdownMenuContent(align="center")
        DropdownMenuItem(@select="changePriority(-1)") {{ t('processes.raisePriority', { ni: selected.ni - 1 }) }}
        DropdownMenuItem(@select="changePriority(1)") {{ t('processes.lowerPriority', { ni: selected.ni + 1 }) }}
    button(
      type="button"
      class="inline-flex min-h-9 items-center rounded-full bg-secondary px-4 text-sm font-semibold hover:bg-white/12 disabled:opacity-50"
      :disabled="selectedPending"
      @click="confirmKind = 'kill'"
    ) {{ t('processes.killProcess') }}
    button(
      type="button"
      class="inline-flex min-h-9 items-center rounded-full bg-destructive px-4 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
      :disabled="selectedPending"
      @click="confirmKind = 'terminate'"
    ) {{ t('processes.endProcess') }}

  ConfirmDialog(
    v-model:open="confirmOpen"
    :title="confirmTitle"
    :description="confirmDescription"
    :confirm-label="confirmKind === 'kill' ? t('processes.killProcess') : t('processes.endProcess')"
    :cancel-label="t('common.cancel')"
    @confirm="runConfirmed"
  )
</template>
