<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { NebulaIcon } from '@/components/brand'
import { StatusPill } from '@/components/shared'
import type { StatusPillTone } from '@/components/shared/StatusPill.vue'
import type { AlertEvent } from '@/types/alert'
import { ALERT_PRESETS } from '@/modules/alerts/utils/alertPresets'

// Lista master (source/Alerts.dc.html): righe-pulsante con icona 40px,
// titolo, risorsa mono, badge + ora; selezionata accento 14% con contorno.
defineProps<{
  events: AlertEvent[]
  selectedId?: string | null
  loading?: boolean
  error?: string | null
}>()

const emit = defineEmits<{ select: [event: AlertEvent] }>()

const { t } = useI18n()

function title(event: AlertEvent) {
  const preset = ALERT_PRESETS.find((item) => item.key === event.presetKey)
  return preset ? t(`alerts.messages.${preset.messageKey}`) : t('alerts.unknownAlert')
}

function stateLabel(state: AlertEvent['state']) {
  return t(`alerts.state${state.charAt(0).toUpperCase()}${state.slice(1)}`)
}

function stateTone(state: AlertEvent['state']): StatusPillTone {
  if (state === 'resolved') return 'resolved'
  if (state === 'acknowledged') return 'acknowledged'
  return 'triggered'
}

function iconClass(event: AlertEvent) {
  if (event.state === 'resolved') return 'bg-success/12 text-success'
  if (event.state === 'acknowledged') return 'bg-warning/12 text-warning-text'
  return 'bg-destructive/12 text-destructive-icon'
}

function formatTime(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(timestamp)
}
</script>

<template lang="pug">
section(
  :aria-label="t('alerts.eventListTitle')"
  class="flex min-w-0 flex-[1_1_380px] flex-col gap-1.5 rounded-xl border border-border bg-card p-2.5"
)
  p(v-if="error" role="alert" class="px-4 py-3 text-13 text-destructive-text") {{ error }}
  p(v-if="loading && events.length === 0" class="px-4 py-6 text-center text-13 text-muted-foreground") {{ t('alerts.loading') }}
  div(v-else-if="events.length === 0" class="flex flex-col items-center gap-1 px-4 py-8 text-center")
    span(class="font-semibold") {{ t('alerts.emptyTitle') }}
    span(class="text-13 text-muted-foreground") {{ t('alerts.emptyDescription') }}
  button(
    v-for="event in events"
    :key="event.id"
    type="button"
    :aria-pressed="selectedId === event.id"
    class="flex w-full items-center gap-3.5 rounded-lg px-3.5 py-3 text-left transition-colors duration-150"
    :class="selectedId === event.id ? 'bg-primary/14 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--primary)_30%,transparent)]' : 'bg-white/2 hover:bg-white/4'"
    @click="emit('select', event)"
  )
    span(class="inline-flex size-10 shrink-0 items-center justify-center rounded-md" :class="iconClass(event)")
      NebulaIcon(:name="event.state === 'resolved' ? 'check' : 'error'" :size="18")
    span(class="flex min-w-0 flex-1 flex-col gap-[3px]")
      span(class="font-semibold") {{ title(event) }}
      span(class="truncate font-mono text-xs text-[#b4b4c2]") {{ event.resourceKey }}
    span(class="flex flex-col items-end gap-1")
      StatusPill(:tone="stateTone(event.state)" :label="stateLabel(event.state)")
      span(class="font-mono text-xs text-muted-foreground") {{ formatTime(event.lastUpdatedAt) }}
</template>
