<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useAlertsStore } from '@/modules/alerts/store'
import { useAlertMonitorViewer } from '@/modules/alerts/composables/useAlertMonitor'
import { exportAlertLog } from '@/modules/alerts/composables/useAlertExport'
import AlertList from '@/modules/alerts/components/AlertList.vue'
import AlertDetail from '@/modules/alerts/components/AlertDetail.vue'
import { useDaemonsStore } from '@/modules/daemons/store'
import { FilterPills, SearchField, StatTile } from '@/components/shared'
import type { FilterPill } from '@/components/shared/FilterPills.vue'
import { ALERT_PRESETS } from '@/modules/alerts/utils/alertPresets'
import { usePageHeader } from '@/composables/usePageHeader'
import type { AlertEvent } from '@/types/alert'
import { stateFilterOf, withStateFilter, type AlertStateFilter as StateFilter } from '@/modules/alerts/utils/stateFilter'

const { t } = useI18n()
const store = useAlertsStore()
const monitor = useAlertMonitorViewer()
const daemonsStore = useDaemonsStore()
const { pendingNames } = storeToRefs(daemonsStore)
const { events, filteredEvents, activeAlertCount, degradedSources, sourceHealth, filters } = storeToRefs(store)
const { setHeader, clearHeader } = usePageHeader()

const selectedId = ref<string | null>(null)
const selectedEvent = computed(() => selectedId.value ? events.value.find((event) => event.id === selectedId.value) ?? null : null)
const initialLoading = computed(() => monitor.isRunning.value && sourceHealth.value.length === 0)
const monitorLoading = monitor.isLoading
const monitorError = monitor.error

// Conteggi non filtrati: "Active" usa la stessa fonte di banner e sidebar.
const acknowledgedCount = computed(() => events.value.filter((event) => event.state === 'acknowledged').length)
const resolvedCount = computed(() => events.value.filter((event) => event.state === 'resolved').length)

const stateFilter = computed<StateFilter>(() => stateFilterOf(filters.value))

const chips = computed<FilterPill<StateFilter>[]>(() => [
  { value: 'all', label: t('alerts.filterAll'), count: events.value.length },
  { value: 'triggered', label: t('alerts.stateTriggered'), count: activeAlertCount.value },
  { value: 'acknowledged', label: t('alerts.stateAcknowledged'), count: acknowledgedCount.value },
  { value: 'resolved', label: t('alerts.stateResolved'), count: resolvedCount.value },
])

function setStateFilter(value: StateFilter | StateFilter[]) {
  const next = Array.isArray(value) ? value[0] ?? 'all' : value
  store.setFilters(withStateFilter(filters.value, next))
}

function select(event: AlertEvent) {
  selectedId.value = event.id
}

function acknowledge(event: AlertEvent) {
  store.acknowledge(event.id, Date.now())
}

async function exportEvent(_event: AlertEvent) {
  await exportAlertLog(events.value, sourceHealth.value)
}

function restartUnit(event: AlertEvent) {
  void daemonsStore.restart(event.resourceKey)
}

// Filtro testuale della toolbar: solo presentazione, sopra i filtri dello store.
const search = ref('')

function eventText(event: AlertEvent): string {
  const preset = ALERT_PRESETS.find((item) => item.key === event.presetKey)
  const title = preset ? t(`alerts.messages.${preset.messageKey}`) : ''
  return `${title} ${event.resourceKey} ${event.category}`.toLowerCase()
}

const visibleEvents = computed(() => {
  const q = search.value.trim().toLowerCase()
  return q ? filteredEvents.value.filter((event) => eventText(event).includes(q)) : filteredEvents.value
})

// Selezione automatica del primo evento visibile (master-detail).
watch(visibleEvents, (list) => {
  if (!list.some((event) => event.id === selectedId.value)) selectedId.value = list[0]?.id ?? null
}, { immediate: true })

function syncHeader() {
  setHeader({
    title: t('alerts.title'),
    subtitle: t('alerts.subtitle', { active: activeAlertCount.value, total: events.value.length }),
    live: true,
    toolsComponent: null,
    onRefresh: () => monitor.pollNow(),
    refreshLoading: monitorLoading.value,
  })
}

onMounted(syncHeader)
onUnmounted(clearHeader)
watch([activeAlertCount, events, monitorLoading], syncHeader)
</script>

<template lang="pug">
//- Alerts "Modern" (design/nebula-handoff/source/Alerts.dc.html)
div(class="flex flex-col gap-2.5 pb-2.5")
  section(:aria-label="t('alerts.summaryLabel')" class="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-2.5")
    StatTile(:tone="activeAlertCount > 0 ? 'bad' : 'default'" :label="t('alerts.active')" :value="activeAlertCount")
    StatTile(:label="t('alerts.acknowledged')" :value="acknowledgedCount")
    StatTile(:label="t('alerts.resolved')" :value="resolvedCount")
    StatTile(
      :tone="degradedSources.length ? 'warn' : 'default'"
      :label="t('alerts.degradedSource', degradedSources.length)"
      :value="degradedSources.length"
      :meta="degradedSources.length ? degradedSources.map((source) => source.source).join(', ') : t('alerts.none')"
    )

  div(class="flex flex-wrap items-center gap-2.5")
    SearchField(
      v-model="search"
      class="flex-[1_1_280px]"
      :shortcut="false"
      :label="t('alerts.filterText')"
      :placeholder="t('alerts.filterText')"
    )
    FilterPills(
      :items="chips"
      :model-value="stateFilter"
      :label="t('alerts.filterLabel')"
      @update:model-value="setStateFilter"
    )

  div(class="flex flex-wrap items-start gap-2.5")
    AlertList(
      :events="visibleEvents"
      :loading="initialLoading || monitorLoading"
      :selected-id="selectedId"
      :error="monitorError"
      @select="select"
    )
    AlertDetail(
      :event="selectedEvent"
      :restart-pending="selectedEvent ? pendingNames.has(selectedEvent.resourceKey) : false"
      @acknowledge="acknowledge"
      @export="exportEvent"
      @restart-unit="restartUnit"
    )
</template>
