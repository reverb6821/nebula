<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Daemon } from '@/types/daemon'
import { Switch } from '@/components/ui/switch'
import { ListRow, StatusDot, StatusPill } from '@/components/shared'
import type { StatusPillTone } from '@/components/shared/StatusPill.vue'
import type { StatusDotTone } from '@/components/shared/StatusDot.vue'
import { NebulaIcon } from '@/components/brand'

// Riga unit di Services (source/Daemons.dc.html, classe .row): pallino,
// nome mono + badge, descrizione; a destra pin, Boot, Start/Stop, Restart.
const props = defineProps<{
  daemon: Daemon
  pending: boolean
  favorite: boolean
}>()

const emit = defineEmits<{
  start: []
  stop: []
  restart: []
  toggleEnabled: []
  toggleFavorite: []
}>()

const { t } = useI18n()

const isRunning = computed(() => props.daemon.status === 'active')
const isStatic = computed(() => props.daemon.enabled === 'static')
const isEnabled = computed(() => props.daemon.enabled === 'enabled')

const dotTone = computed<StatusDotTone>(() => ({
  active: 'running',
  failed: 'failed',
  inactive: 'idle',
  unknown: 'warning',
} as const)[props.daemon.status])

const pillTone = computed<StatusPillTone>(() => ({
  active: 'active',
  failed: 'failed',
  inactive: 'inactive',
  unknown: 'unknown',
} as const)[props.daemon.status])

const statusLabel = computed(() => ({
  active: t('daemons.statusActive'),
  failed: t('daemons.statusFailed'),
  inactive: t('daemons.statusInactive'),
  unknown: t('daemons.statusUnknown'),
})[props.daemon.status])

const bootLabel = computed(() => isStatic.value
  ? t('services.staticUnit', { name: props.daemon.name })
  : t('services.bootAria', { name: props.daemon.name }))

const iconButton = 'inline-flex size-10 shrink-0 items-center justify-center rounded-md text-subtle-foreground transition-colors hover:bg-white/7 hover:text-white disabled:opacity-50'
</script>

<template lang="pug">
ListRow(:tone="favorite ? 'accent' : 'default'")
  StatusDot(:tone="dotTone" size="md")
  div(class="flex min-w-0 flex-[1_1_240px] flex-col gap-[3px]")
    span(class="flex flex-wrap items-center gap-2.5")
      span(class="font-mono font-semibold break-all")
        | {{ daemon.name }}
        span(class="text-[#6e6e80]") .service
      StatusPill(:tone="pillTone" :label="statusLabel")
    span(
      v-if="daemon.description && daemon.description !== daemon.name"
      class="truncate text-13 text-muted-foreground"
    ) {{ daemon.description }}
  button(
    type="button"
    :class="[iconButton, favorite ? 'text-warning-text hover:text-warning-text' : '']"
    :aria-label="favorite ? t('services.unpin', { name: daemon.name }) : t('services.pin', { name: daemon.name })"
    :aria-pressed="favorite"
    @click="emit('toggleFavorite')"
  )
    NebulaIcon(:name="favorite ? 'pin-filled' : 'pin'" :size="16")
  label(class="flex min-h-11 items-center gap-2.5 text-xs text-muted-foreground")
    | {{ t('daemons.bootLabel') }}
    Switch(
      :model-value="isEnabled"
      :disabled="pending || isStatic"
      :aria-label="bootLabel"
      @update:model-value="emit('toggleEnabled')"
    )
  button(
    type="button"
    :class="[iconButton, isRunning ? '' : 'text-success hover:text-success']"
    :disabled="pending"
    :aria-label="isRunning ? t('services.stopUnit', { name: daemon.name }) : t('services.startUnit', { name: daemon.name })"
    @click="isRunning ? emit('stop') : emit('start')"
  )
    NebulaIcon(:name="isRunning ? 'stop' : 'start'" :size="16")
  button(
    type="button"
    :class="iconButton"
    :disabled="pending"
    :aria-label="t('services.restartUnit', { name: daemon.name })"
    @click="emit('restart')"
  )
    NebulaIcon(name="restart" :size="16" :class="{ 'animate-spin': pending }")
</template>
