<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DockerContainer } from '@/types/docker'
import { StatusPill } from '@/components/shared'
import { NebulaIcon } from '@/components/brand'

// Card container (source/Docker.dc.html): icona 44px su superficie di
// stato, nome 16px, immagine mono, badge; vassoio con Logs e azioni.
// In esecuzione: contorno verde tenue.
const props = defineProps<{
  container: DockerContainer
  pending: boolean
}>()

const emit = defineEmits<{
  logs: []
  start: []
  stop: []
  restart: []
  remove: []
}>()

const { t } = useI18n()

const running = computed(() => props.container.status === 'running')
const statusLabel = computed(() => t(`overview.containerStatus.${props.container.status}`))

const iconButton = 'inline-flex size-10 shrink-0 items-center justify-center rounded-md text-subtle-foreground transition-colors hover:bg-white/7 hover:text-white disabled:opacity-50'
</script>

<template lang="pug">
article(
  class="flex flex-col gap-4 rounded-xl border border-border bg-card p-5"
  :class="running ? 'shadow-[inset_0_0_0_1px_rgb(126_226_168/0.18)]' : ''"
)
  div(class="flex items-start gap-3.5")
    span(
      class="inline-flex size-11 shrink-0 items-center justify-center rounded-[14px]"
      :class="running ? 'bg-success/12 text-success' : 'bg-white/5 text-muted-foreground'"
    )
      NebulaIcon(name="containers" :size="20")
    div(class="flex min-w-0 flex-1 flex-col gap-[3px]")
      h3(class="truncate text-base font-semibold") {{ container.name }}
      span(class="truncate font-mono text-xs text-muted-foreground" :title="container.image") {{ container.image }}
    StatusPill(
      :tone="running ? 'running' : container.status === 'dead' ? 'failed' : 'exited'"
      :label="statusLabel"
      class="px-2.5 py-1"
    )
  div(class="flex items-center gap-1 rounded-[14px] bg-muted p-1.5")
    button(
      type="button"
      class="inline-flex min-h-9 items-center gap-2 rounded-md px-3 text-sm font-semibold hover:bg-white/7"
      @click="emit('logs')"
    )
      NebulaIcon(name="logs" :size="16")
      | {{ t('docker.logs') }}
    span(class="flex-1")
    button(
      v-if="running"
      type="button"
      :class="iconButton"
      :disabled="pending"
      :aria-label="t('docker.stopContainer', { name: container.name })"
      @click="emit('stop')"
    )
      NebulaIcon(name="stop" :size="16")
    button(
      v-else
      type="button"
      :class="[iconButton, 'text-success hover:text-success']"
      :disabled="pending"
      :aria-label="t('docker.startContainer', { name: container.name })"
      @click="emit('start')"
    )
      NebulaIcon(name="start" :size="16")
    button(
      type="button"
      :class="iconButton"
      :disabled="pending"
      :aria-label="t('docker.restartContainer', { name: container.name })"
      @click="emit('restart')"
    )
      NebulaIcon(name="restart" :size="16" :class="{ 'animate-spin': pending }")
    button(
      type="button"
      :class="[iconButton, 'text-destructive-icon hover:text-destructive-icon']"
      :disabled="pending"
      :aria-label="t('docker.removeContainer', { name: container.name })"
      @click="emit('remove')"
    )
      NebulaIcon(name="delete" :size="16")
</template>
