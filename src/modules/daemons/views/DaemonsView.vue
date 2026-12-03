<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { FilterPills, ListRow, SearchField, SharedAlert, StatTile } from '@/components/shared'
import type { FilterPill } from '@/components/shared/FilterPills.vue'
import { NebulaIcon } from '@/components/brand'
import { usePageHeader } from '@/composables/usePageHeader'
import type { Daemon } from '@/types/daemon'
import { useDaemonsStore } from '../store'
import DaemonRow from '../components/DaemonRow.vue'

type UnitFilter = 'all' | 'running' | 'failed' | 'inactive' | 'boot'

const { t } = useI18n()
const store = useDaemonsStore()
const {
  daemons, loading, error, stats, search, filters,
  filteredFavorites, allFilteredNonFav, filteredNonFav, hasMore, pendingNames, favoritesArray,
} = storeToRefs(store)
const { setHeader, clearHeader } = usePageHeader()

const subtitle = computed(() =>
  `systemd · ${t('daemons.running', { n: stats.value.active })} · ` +
  `${t('daemons.failed', { n: stats.value.failed })} · ` +
  t('services.unitsCount', { n: stats.value.total }),
)

function syncHeader() {
  setHeader({
    title: t('services.title'),
    subtitle: subtitle.value,
    live: true,
    toolsComponent: null,
    onRefresh: () => store.fetch(),
    refreshLoading: loading.value,
  })
}

onMounted(() => {
  syncHeader()
  void store.fetch()
})
watch([subtitle, loading], syncHeader)
onUnmounted(clearHeader)

// ─── Filtri (chip a selezione singola, mappati sui filtri dello store) ──────

const activeFilter = computed<UnitFilter>(() => {
  const { status, enabled } = filters.value
  if (enabled.length === 1 && enabled[0] === 'enabled' && status.length === 0) return 'boot'
  if (status.length === 1 && enabled.length === 0) {
    if (status[0] === 'active') return 'running'
    if (status[0] === 'failed') return 'failed'
    if (status[0] === 'inactive') return 'inactive'
  }
  return 'all'
})

function setFilter(value: UnitFilter | UnitFilter[]) {
  const next = Array.isArray(value) ? value[0] ?? 'all' : value
  store.setFilters({
    status: next === 'running' ? ['active'] : next === 'failed' ? ['failed'] : next === 'inactive' ? ['inactive'] : [],
    enabled: next === 'boot' ? ['enabled'] : [],
  })
}

const inactiveCount = computed(() => daemons.value.filter((d) => d.status === 'inactive').length)
const bootCount = computed(() => daemons.value.filter((d) => d.enabled === 'enabled').length)

const chips = computed<FilterPill<UnitFilter>[]>(() => [
  { value: 'all', label: t('services.filterAll'), count: stats.value.total },
  { value: 'running', label: t('services.filterRunning'), count: stats.value.active },
  { value: 'failed', label: t('services.filterFailed'), count: stats.value.failed, tone: 'destructive' },
  { value: 'inactive', label: t('services.filterInactive'), count: inactiveCount.value },
  { value: 'boot', label: t('services.filterBoot') },
])

// ─── Sezioni ────────────────────────────────────────────────────────────────

const failedUnits = computed(() =>
  [...filteredFavorites.value, ...allFilteredNonFav.value].filter((d) => d.status === 'failed'),
)
const remaining = computed(() => allFilteredNonFav.value.length - filteredNonFav.value.length)
const isEmpty = computed(() => filteredFavorites.value.length === 0 && allFilteredNonFav.value.length === 0)

function isPending(name: string) {
  return pendingNames.value.has(name)
}

function isFavorite(daemon: Daemon) {
  return favoritesArray.value.includes(daemon.name)
}
</script>

<template lang="pug">
//- Services "Modern" (design/nebula-handoff/source/Daemons.dc.html)
div(class="flex flex-col gap-2.5 pb-2.5")
  section(
    :aria-label="t('services.summary')"
    class="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-2.5"
  )
    StatTile(tone="ok" :label="t('services.tileRunning')" :value="stats.active" :meta="t('services.tileRunningMeta')")
    StatTile(:tone="stats.failed > 0 ? 'bad' : 'default'" :label="t('services.tileFailed')" :value="stats.failed")
    StatTile(:label="t('services.tileInactive')" :value="inactiveCount")
    StatTile(:label="t('services.tileBoot')" :value="bootCount")

  div(class="flex flex-wrap items-center gap-2.5")
    SearchField(
      v-model="search"
      class="flex-[1_1_280px]"
      :label="t('services.searchLabel')"
      :placeholder="t('services.filterPlaceholder')"
    )
    FilterPills(
      :items="chips"
      :model-value="activeFilter"
      :label="t('services.filterLabel')"
      @update:model-value="setFilter"
    )

  SharedAlert(v-if="error" variant="destructive" :title="t('common.error')" :description="error")

  section(
    v-if="loading && daemons.length === 0"
    class="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-[18px]"
    aria-hidden="true"
  )
    div(v-for="i in 8" :key="i" class="h-16 animate-pulse rounded-lg bg-white/2")

  template(v-else)
    //- Failed: in alto, con l'azione accanto
    section(
      v-if="failedUnits.length"
      aria-labelledby="failed-h"
      class="flex flex-col gap-2 rounded-xl border border-border bg-card p-[18px]"
    )
      h2(id="failed-h" class="flex items-center gap-2 px-1.5 pt-1 pb-1.5 text-15 font-semibold")
        NebulaIcon(name="error" :size="16" class="text-destructive-icon")
        | {{ t('services.failedSection') }}
      ListRow(v-for="unit in failedUnits" :key="unit.name" tone="danger")
        div(class="flex min-w-0 flex-[1_1_260px] flex-col gap-[3px]")
          span(class="font-mono font-semibold break-all")
            | {{ unit.name }}
            span(class="text-[#c9a7a2]") .service
          span(class="text-13 text-[#c9a7a2]") {{ t('services.enteredFailed') }}
        button(
          type="button"
          class="inline-flex min-h-9 items-center gap-2 rounded-full bg-destructive px-4 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
          :disabled="isPending(unit.name)"
          :aria-label="t('services.restartUnit', { name: unit.name })"
          @click="store.restart(unit.name)"
        )
          NebulaIcon(name="restart" :size="16")
          | {{ t('common.restart') }}

    //- Units: prima le fissate, poi l'elenco per nome
    section(aria-labelledby="units-h" class="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-[18px]")
      div(class="flex items-center gap-2.5 px-1.5 pt-1 pb-1.5")
        h2(id="units-h" class="flex-1 text-15 font-semibold") {{ t('services.units') }}
        span(class="text-xs text-muted-foreground") {{ t('services.pinnedFirst') }}
      p(v-if="isEmpty" class="px-1.5 py-4 text-center text-13 text-muted-foreground")
        | {{ daemons.length ? t('daemons.noMatch') : t('daemons.notFound') }}
      DaemonRow(
        v-for="daemon in filteredFavorites"
        :key="`fav-${daemon.name}`"
        :daemon="daemon"
        :pending="isPending(daemon.name)"
        favorite
        @start="store.start(daemon.name)"
        @stop="store.stop(daemon.name)"
        @restart="store.restart(daemon.name)"
        @toggle-enabled="store.toggleEnabled(daemon.name)"
        @toggle-favorite="store.toggleFavorite(daemon.name)"
      )
      DaemonRow(
        v-for="daemon in filteredNonFav"
        :key="daemon.name"
        :daemon="daemon"
        :pending="isPending(daemon.name)"
        :favorite="isFavorite(daemon)"
        @start="store.start(daemon.name)"
        @stop="store.stop(daemon.name)"
        @restart="store.restart(daemon.name)"
        @toggle-enabled="store.toggleEnabled(daemon.name)"
        @toggle-favorite="store.toggleFavorite(daemon.name)"
      )
      div(v-if="hasMore" class="flex justify-center pt-2")
        button(
          type="button"
          class="inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold text-primary-text hover:bg-white/7"
          @click="store.loadMore()"
        ) {{ t('services.showMore', remaining) }}
</template>
