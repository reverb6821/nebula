<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download } from '@lucide/vue'
import { StatusPill } from '@/components/shared'
import type { StatusPillTone } from '@/components/shared/StatusPill.vue'
import { NebulaIcon } from '@/components/brand'
import type { AlertEvent } from '@/types/alert'
import { ALERT_PRESETS } from '@/modules/alerts/utils/alertPresets'

// Dettaglio alert (source/Alerts.dc.html): badge stato e sorgente, titolo
// 22px, risorsa in accento mono, tre sottocard, timeline, azioni a pillola.
const props = defineProps<{
  event?: AlertEvent | null
  restartPending?: boolean
}>()

const emit = defineEmits<{
  acknowledge: [event: AlertEvent]
  export: [event: AlertEvent]
  restartUnit: [event: AlertEvent]
}>()

const { t } = useI18n()

const preset = computed(() => props.event ? ALERT_PRESETS.find((item) => item.key === props.event?.presetKey) : undefined)
const title = computed(() => preset.value ? t(`alerts.messages.${preset.value.messageKey}`) : t('alerts.unknownAlert'))
const canAcknowledge = computed(() => props.event?.state === 'triggered')
const isService = computed(() => props.event?.category === 'services')
const occurrences = computed(() => props.event?.transitions.filter((tr) => tr.state === 'triggered').length ?? 0)

const stateTone = computed<StatusPillTone>(() => {
  const state = props.event?.state
  if (state === 'resolved') return 'resolved'
  if (state === 'acknowledged') return 'acknowledged'
  return 'triggered'
})

function stateLabel(state: AlertEvent['state']) {
  return t(`alerts.state${state.charAt(0).toUpperCase()}${state.slice(1)}`)
}

function dotClass(state: AlertEvent['state']) {
  if (state === 'resolved') return 'bg-success shadow-[0_0_0_4px_rgb(126_226_168/0.15)]'
  if (state === 'acknowledged') return 'bg-warning shadow-[0_0_0_4px_rgb(246_211_45/0.15)]'
  return 'bg-destructive shadow-[0_0_0_4px_rgb(255_107_90/0.15)]'
}

const pill = 'inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-50'

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(timestamp)
}

function formatTime(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(timestamp)
}
</script>

<template lang="pug">
section(
  :aria-label="t('alerts.detailTitle')"
  class="flex min-w-0 flex-[1.4_1_460px] flex-col gap-[22px] rounded-xl border border-border bg-card p-[26px]"
)
  template(v-if="event")
    div(class="flex flex-col gap-2.5")
      span(class="flex flex-wrap gap-2")
        StatusPill(:tone="stateTone" :label="stateLabel(event.state)" class="px-2.5 py-1")
        StatusPill(tone="inactive" :label="t(`alerts.category.${event.category}`)" class="px-2.5 py-1 text-subtle-foreground")
      h2(class="text-[1.375rem] font-bold tracking-[-0.02em]") {{ title }}
      span(class="font-mono text-sm break-all text-primary-text") {{ event.resourceKey }}{{ isService ? '.service' : '' }}

    div(class="grid grid-cols-[repeat(auto-fit,minmax(min(140px,100%),1fr))] gap-2")
      div(class="flex flex-col gap-1 rounded-lg bg-muted px-4 py-3.5")
        span(class="text-xs text-muted-foreground") {{ t('alerts.firstDetected') }}
        span(class="font-mono font-semibold") {{ formatDate(event.firstDetectedAt) }}
      div(class="flex flex-col gap-1 rounded-lg bg-muted px-4 py-3.5")
        span(class="text-xs text-muted-foreground") {{ t('alerts.observed') }}
        span(class="font-mono font-semibold" :class="event.state === 'triggered' ? 'text-destructive-icon' : undefined")
          | {{ event.observedValue ?? t('alerts.notAvailable') }} / {{ event.threshold }}
      div(class="flex flex-col gap-1 rounded-lg bg-muted px-4 py-3.5")
        span(class="text-xs text-muted-foreground") {{ t('alerts.occurrences') }}
        span(class="font-mono font-semibold") {{ occurrences }}

    div(class="flex flex-col gap-3")
      h3(class="text-sm font-semibold text-subtle-foreground") {{ t('alerts.timeline') }}
      ol(class="flex flex-col gap-3")
        li(
          v-for="transition in event.transitions"
          :key="`${transition.state}-${transition.at}`"
          class="flex items-start gap-3.5"
        )
          span(class="mt-[5px] size-2.5 shrink-0 rounded-full" :class="dotClass(transition.state)" aria-hidden="true")
          span(class="flex flex-col gap-0.5")
            span(class="font-semibold") {{ t('alerts.timelineEntry', { state: stateLabel(transition.state) }) }}
            span(class="font-mono text-xs text-muted-foreground")
              | {{ formatTime(transition.at) }}
              template(v-if="transition.observedValue !== null")  · {{ t('alerts.observedShort', { value: transition.observedValue }) }}

    div(class="flex flex-wrap gap-2 border-t border-border pt-[18px]")
      button(
        type="button"
        :class="[pill, 'bg-primary text-primary-foreground hover:bg-primary/90']"
        :disabled="!canAcknowledge"
        @click="emit('acknowledge', event)"
      )
        NebulaIcon(name="check" :size="16")
        | {{ t('alerts.acknowledge') }}
      button(
        v-if="isService"
        type="button"
        :class="[pill, 'bg-secondary hover:bg-white/12']"
        :disabled="restartPending"
        @click="emit('restartUnit', event)"
      )
        NebulaIcon(name="restart" :size="16")
        | {{ t('alerts.restartUnit') }}
      RouterLink(v-if="isService" to="/services" :class="[pill, 'bg-secondary hover:bg-white/12']")
        NebulaIcon(name="services" :size="16")
        | {{ t('alerts.openInServices') }}
      span(class="flex-1")
      button(
        type="button"
        :class="[pill, 'bg-transparent text-[#b4b4c2] hover:bg-white/7 hover:text-white']"
        @click="emit('export', event)"
      )
        Download(class="size-4" :stroke-width="1.5" aria-hidden="true")
        | {{ t('alerts.export') }}

  div(v-else class="flex flex-1 flex-col items-center justify-center gap-1 py-10 text-center")
    span(class="font-semibold") {{ t('alerts.detailEmptyTitle') }}
    span(class="text-13 text-muted-foreground") {{ t('alerts.detailEmptyDescription') }}
</template>
