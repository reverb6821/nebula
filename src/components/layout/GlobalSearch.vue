<script setup lang="ts">
import { computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useEventListener } from '@vueuse/core'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { NebulaIcon, type NebulaIconName } from '@/components/brand'
import { useGlobalSearch } from '@/composables/useGlobalSearch'
import { useProcessesStore } from '@/modules/process/store'
import { useDaemonsStore } from '@/modules/daemons/store'
import { useDockerStore } from '@/modules/docker/store'

const { t } = useI18n()
const router = useRouter()
const { open } = useGlobalSearch()

const processesStore = useProcessesStore()
const daemonsStore = useDaemonsStore()
const dockerStore = useDockerStore()
const { processes } = storeToRefs(processesStore)
const { daemons } = storeToRefs(daemonsStore)
const { containers, connected } = storeToRefs(dockerStore)

// Elenchi limitati: il filtro del Command lavora sul DOM, e qualche
// centinaio di voci per gruppo basta per una ricerca rapida.
const MAX_PER_GROUP = 200

const pages: { key: string; to: string; icon: NebulaIconName }[] = [
  { key: 'overview', to: '/overview', icon: 'overview' },
  { key: 'processes', to: '/processes', icon: 'processes' },
  { key: 'services', to: '/services', icon: 'services' },
  { key: 'containers', to: '/containers', icon: 'containers' },
  { key: 'alerts', to: '/alerts', icon: 'alerts' },
  { key: 'preferences', to: '/preferences', icon: 'preferences' },
]

const processItems = computed(() => processes.value.slice(0, MAX_PER_GROUP))
const serviceItems = computed(() => daemons.value.slice(0, MAX_PER_GROUP))
const containerItems = computed(() => containers.value.slice(0, MAX_PER_GROUP))

// Ctrl K / Cmd K da qualsiasi pagina.
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    open.value = !open.value
  }
})

// All'apertura carica gli elenchi non ancora letti (stesse API delle pagine).
watch(open, (isOpen) => {
  if (!isOpen) return
  if (processes.value.length === 0) void processesStore.fetch()
  if (daemons.value.length === 0) void daemonsStore.fetch()
  if (connected.value) void dockerStore.refresh()
})

function go(to: string) {
  open.value = false
  void router.push(to)
}

function openProcess(pid: number, name: string) {
  processesStore.search = name
  processesStore.select(pid)
  go('/processes')
}

function openService(name: string) {
  daemonsStore.search = name
  go('/services')
}

function openContainer(name: string) {
  dockerStore.activeTab = 'containers'
  dockerStore.search = name
  go('/containers')
}
</script>

<template lang="pug">
CommandDialog(
  v-model:open="open"
  :title="t('globalSearch.title')"
  :description="t('globalSearch.description')"
)
  CommandInput(:placeholder="t('globalSearch.placeholder')")
  CommandList(class="max-h-[60vh]")
    CommandEmpty {{ t('globalSearch.empty') }}
    CommandGroup(:heading="t('globalSearch.pages')")
      CommandItem(
        v-for="page in pages"
        :key="page.key"
        :value="`page ${t(`sidebar.items.${page.key}`)}`"
        @select="go(page.to)"
      )
        NebulaIcon(:name="page.icon" :size="16" class="text-muted-foreground")
        span {{ t(`sidebar.items.${page.key}`) }}
    CommandGroup(v-if="processItems.length" :heading="t('globalSearch.processes')")
      CommandItem(
        v-for="p in processItems"
        :key="`p-${p.pid}`"
        :value="`process ${p.pid} ${p.name} ${p.user}`"
        @select="openProcess(p.pid, p.name)"
      )
        NebulaIcon(name="processes" :size="16" class="text-muted-foreground")
        span(class="min-w-0 flex-1 truncate font-medium") {{ p.name }}
        span(class="font-mono text-xs text-muted-foreground") {{ p.pid }}
    CommandGroup(v-if="serviceItems.length" :heading="t('globalSearch.services')")
      CommandItem(
        v-for="d in serviceItems"
        :key="`s-${d.name}`"
        :value="`service ${d.name} ${d.description}`"
        @select="openService(d.name)"
      )
        NebulaIcon(name="services" :size="16" class="text-muted-foreground")
        span(class="min-w-0 flex-1 truncate font-mono text-13") {{ d.name }}.service
    CommandGroup(v-if="containerItems.length" :heading="t('globalSearch.containers')")
      CommandItem(
        v-for="c in containerItems"
        :key="`c-${c.id}`"
        :value="`container ${c.name} ${c.image} ${c.shortId}`"
        @select="openContainer(c.name)"
      )
        NebulaIcon(name="containers" :size="16" class="text-muted-foreground")
        span(class="min-w-0 flex-1 truncate font-medium") {{ c.name }}
        span(class="truncate font-mono text-xs text-muted-foreground") {{ c.image }}
</template>
