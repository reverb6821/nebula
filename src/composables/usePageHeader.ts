import { defineStore } from 'pinia'
import { shallowRef, ref, type Component } from 'vue'

export interface HeaderBackLink {
  to: string
  label: string
}

interface HeaderState {
  title: string
  subtitle?: string
  // Pallino verde "live" prima del sottotitolo (pagine con dati in tempo reale)
  live?: boolean
  // Pulsante a pillola "<- Preferences" prima del titolo (pagine figlie)
  back?: HeaderBackLink | null
  // Ricerca globale e Refresh nell'header (false sulle pagine statiche, es. Privacy)
  search?: boolean
  // Azioni della pagina, prima della ricerca globale
  toolsComponent: Component | null
  toolsProps?: Record<string, unknown>
  // Accanto al titolo (es. Tabs Containers / Images)
  titleComponent?: Component | null
  titleProps?: Record<string, unknown>
  onRefresh?: (() => void) | null
  refreshLoading?: boolean
}

export const usePageHeader = defineStore('pageHeader', () => {
  const title          = ref('Nebula')
  const subtitle       = ref<string | undefined>(undefined)
  const live           = ref(false)
  const back           = ref<HeaderBackLink | null>(null)
  const search         = ref(true)
  const toolsComponent = shallowRef<Component | null>(null)
  const toolsProps     = ref<Record<string, unknown>>({})
  const titleComponent = shallowRef<Component | null>(null)
  const titleProps     = ref<Record<string, unknown>>({})
  const onRefresh      = ref<(() => void) | null>(null)
  const refreshLoading = ref(false)

  function setHeader(state: HeaderState) {
    title.value          = state.title
    subtitle.value       = state.subtitle
    live.value           = state.live ?? false
    back.value           = state.back ?? null
    search.value         = state.search ?? true
    toolsComponent.value = state.toolsComponent
    toolsProps.value     = state.toolsProps ?? {}
    titleComponent.value = state.titleComponent ?? null
    titleProps.value     = state.titleProps ?? {}
    onRefresh.value      = state.onRefresh ?? null
    refreshLoading.value = state.refreshLoading ?? false
  }

  function clearHeader() {
    title.value          = 'Nebula'
    subtitle.value       = undefined
    live.value           = false
    back.value           = null
    search.value         = true
    toolsComponent.value = null
    toolsProps.value     = {}
    titleComponent.value = null
    titleProps.value     = {}
    onRefresh.value      = null
    refreshLoading.value = false
  }

  return {
    title, subtitle, live, back, search, toolsComponent, toolsProps, titleComponent, titleProps,
    onRefresh, refreshLoading,
    setHeader, clearHeader,
  }
})
