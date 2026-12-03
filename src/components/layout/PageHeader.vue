<script setup lang="ts">
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft } from '@lucide/vue'
import { useSidebar } from '@/components/ui/sidebar'
import { NebulaIcon } from '@/components/brand'
import { useGlobalSearch } from '@/composables/useGlobalSearch'
import type { HeaderBackLink } from '@/composables/usePageHeader'

// Header di pagina "Modern" (DESIGN.md §3): nessuno sfondo, H1 + sottotitolo
// a sinistra, poi azioni della pagina, ricerca globale, Refresh e trigger
// della sidebar come icon button 40x40.
defineProps<{
  title: string
  subtitle?: string
  live?: boolean
  back?: HeaderBackLink | null
  search?: boolean
  titleComponent?: Component | null
  titleProps?: Record<string, unknown>
  toolsComponent?: Component | null
  toolsProps?: Record<string, unknown>
  onRefresh?: (() => void) | null
  refreshLoading?: boolean
}>()

const { t } = useI18n()
const { show: openSearch } = useGlobalSearch()
const { toggleSidebar } = useSidebar()

const iconButton = 'inline-flex size-10 shrink-0 items-center justify-center rounded-md text-subtle-foreground transition-colors hover:bg-white/7 hover:text-white focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50'
</script>

<template lang="pug">
header(class="flex shrink-0 flex-wrap items-center gap-2.5 py-1.5 pr-1.5 pl-2")
  RouterLink(
    v-if="back"
    :to="back.to"
    class="inline-flex min-h-9 items-center gap-2 rounded-full bg-white/7 py-0 pr-3.5 pl-2.5 text-sm font-semibold text-subtle-foreground transition-colors hover:bg-white/12 hover:text-white"
    :aria-label="t('header.back', { page: back.label })"
  )
    ChevronLeft(class="size-4" :stroke-width="1.5" aria-hidden="true")
    | {{ back.label }}

  div(class="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5")
    h1(class="text-h1 font-bold tracking-[-0.02em]") {{ title }}
    span(v-if="subtitle" class="flex items-center gap-2 text-13 text-muted-foreground")
      span(v-if="live" class="live-dot" aria-hidden="true")
      | {{ subtitle }}

  component(v-if="titleComponent" :is="titleComponent" v-bind="titleProps")
  component(v-if="toolsComponent" :is="toolsComponent" v-bind="toolsProps")

  button(
    v-if="search !== false"
    type="button"
    class="flex min-h-11 min-w-[220px] flex-[0_1_420px] items-center gap-2.5 rounded-[14px] border border-white/7 bg-card py-0 pr-2 pl-3.5 text-left text-muted-foreground transition-colors hover:border-white/12"
    :aria-label="t('header.searchPlaceholder')"
    aria-keyshortcuts="Control+K"
    @click="openSearch"
  )
    NebulaIcon(name="search" :size="16")
    span(class="min-w-0 flex-1 truncate text-sm") {{ t('header.searchPlaceholder') }}
    kbd(class="rounded-[7px] bg-white/6 px-[7px] py-1 font-mono text-2xs text-[#b4b4c2]") {{ t('header.searchShortcut') }}

  button(
    v-if="onRefresh && search !== false"
    type="button"
    :class="iconButton"
    :disabled="refreshLoading"
    :aria-label="t('common.refresh')"
    @click="onRefresh()"
  )
    NebulaIcon(name="refresh" :size="18" :class="{ 'animate-spin': refreshLoading }")
  button(
    type="button"
    :class="iconButton"
    :aria-label="t('header.toggleSidebar')"
    aria-keyshortcuts="Control+B"
    @click="toggleSidebar"
  )
    NebulaIcon(name="sidebar" :size="18")
</template>
