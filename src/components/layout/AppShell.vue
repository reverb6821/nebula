<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue'
import { storeToRefs } from 'pinia'
import AppSidebar from './AppSidebar.vue'
import PageHeader from './PageHeader.vue'
import GlobalSearch from './GlobalSearch.vue'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { usePageHeader } from '@/composables/usePageHeader'
import { useAlertMonitorBackground } from '@/modules/alerts/composables/useAlertMonitor'
import { useDockerStore } from '@/modules/docker/store'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'

const header = usePageHeader()
const {
  title, subtitle, live, back, search, titleComponent, titleProps, toolsComponent, toolsProps, onRefresh, refreshLoading,
} = storeToRefs(header)

// Un solo monitor per tutta l'app: prima ogni vista (Dashboard, Alerts)
// ne avviava uno proprio e lo fermava all'unmount, quindi badge sidebar,
// banner e pagina Alerts potevano mostrare conteggi diversi.
// Cadenza lenta in background, piena quando una vista mostra gli alert
// (vedi useAlertMonitorViewer in Overview e Alerts).
const alertMonitor = useAlertMonitorBackground()

// Badge Docker in sidebar (running/totale): connessione all'avvio e
// aggiornamento periodico dell'elenco container.
const dockerStore = useDockerStore()
const DOCKER_BADGE_REFRESH_MS = 60_000
const dockerBadgeTimer = useIntervalFn(() => {
  if (dockerStore.connected) void dockerStore.refresh()
}, DOCKER_BADGE_REFRESH_MS, { immediate: false })

// Con la finestra nascosta il badge non serve: niente `docker ps`.
const visibility = useDocumentVisibility()
watch(visibility, (state) => {
  if (state === 'hidden') dockerBadgeTimer.pause()
  else dockerBadgeTimer.resume()
})

onMounted(() => {
  alertMonitor.start()
  void dockerStore.connect()
  dockerBadgeTimer.resume()
})
onUnmounted(() => {
  alertMonitor.stop()
  dockerBadgeTimer.pause()
})
</script>

<template lang="pug">
//- Shell "Modern" (DESIGN.md §3): fondo con bagliori, sidebar flottante e
//- colonna principale con 10px di margine; header fisso, contenuto a scorrimento.
TooltipProvider(:delay-duration="300")
  SidebarProvider(class="nebula-backdrop h-svh overflow-hidden")
    AppSidebar
    SidebarInset(class="flex h-svh min-w-0 flex-col gap-2.5 overflow-hidden bg-transparent p-2.5 md:pl-0")
      PageHeader(
        :title="title"
        :subtitle="subtitle"
        :live="live"
        :back="back"
        :search="search"
        :title-component="titleComponent"
        :title-props="titleProps"
        :tools-component="toolsComponent"
        :tools-props="toolsProps"
        :on-refresh="onRefresh"
        :refresh-loading="refreshLoading"
      )
      main(class="min-h-0 flex-1 overflow-y-auto rounded-xl")
        RouterView
    GlobalSearch
</template>
