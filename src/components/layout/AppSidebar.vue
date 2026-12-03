<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { NebulaIcon, NebulaLogo, type NebulaIconName } from '@/components/brand'
import { useAlertsStore } from '@/modules/alerts/store'
import { useDaemonsStore } from '@/modules/daemons/store'
import { useDockerStore } from '@/modules/docker/store'
import { useProcessesStore } from '@/modules/process/store'
import { formatUptime, useSystemSummary } from '@/composables/useSystemSummary'
import { appVersion } from '@/lib/platform'

type BadgeKind = 'count' | 'failed' | 'alert'

interface NavItem {
  key: string
  to: string
  icon: NebulaIconName
  badge?: { text: string; kind: BadgeKind; label: string } | null
}

const { t } = useI18n()
const route = useRoute()
const { activeAlertCount } = storeToRefs(useAlertsStore())
const { stats: daemonStats } = storeToRefs(useDaemonsStore())
const { containers, runningCount, connected } = storeToRefs(useDockerStore())
const { processes } = storeToRefs(useProcessesStore())
const { summary } = useSystemSummary()

// Badge solo quando il dato e' noto: niente "0" finti prima del primo fetch.
const items = computed<NavItem[]>(() => [
  { key: 'overview', to: '/overview', icon: 'overview' },
  {
    key: 'processes',
    to: '/processes',
    icon: 'processes',
    badge: processes.value.length > 0
      ? {
          text: String(processes.value.length),
          kind: 'count',
          label: t('sidebar.processCount', { n: processes.value.length }),
        }
      : null,
  },
  {
    key: 'services',
    to: '/services',
    icon: 'services',
    badge: daemonStats.value.failed > 0
      ? {
          text: t('sidebar.failedCount', { n: daemonStats.value.failed }),
          kind: 'failed',
          label: t('sidebar.failedCount', { n: daemonStats.value.failed }),
        }
      : null,
  },
  {
    key: 'containers',
    to: '/containers',
    icon: 'containers',
    badge: connected.value && containers.value.length > 0
      ? {
          text: `${runningCount.value}/${containers.value.length}`,
          kind: 'count',
          label: t('sidebar.runningOf', { running: runningCount.value, total: containers.value.length }),
        }
      : null,
  },
  {
    key: 'alerts',
    to: '/alerts',
    icon: 'alerts',
    badge: activeAlertCount.value > 0
      ? {
          text: String(activeAlertCount.value),
          kind: 'alert',
          label: t('sidebar.alertCount', { n: activeAlertCount.value }),
        }
      : null,
  },
])

const loadText = computed(() => {
  const s = summary.value
  if (!s) return null
  return [s.load1, s.load5, s.load15].map((v) => v.toFixed(2)).join(' · ')
})

// Le pagine figlie (es. /preferences/privacy) tengono attiva la voce madre.
function isActive(to: string): boolean {
  return route.path === to || route.path.startsWith(`${to}/`)
}

const navButtonClass = 'h-auto min-h-11 gap-3 rounded-md px-3 text-sm font-medium text-subtle-foreground hover:bg-white/4 hover:text-white active:bg-white/4 data-[active=true]:bg-transparent data-[active=true]:font-medium data-[active=true]:text-white data-[active=true]:nav-active'
</script>

<template lang="pug">
Sidebar(variant="floating" collapsible="offcanvas")
  SidebarHeader(class="px-2.5 pt-3.5 pb-0")
    div(class="flex items-center gap-3 px-2 pt-1 pb-3.5")
      NebulaLogo(:size="36")
      div(class="flex min-w-0 flex-col")
        span(class="text-base font-bold tracking-[-0.01em] text-white") Nebula
        span(class="truncate text-xs text-muted-foreground") {{ summary?.user || t('sidebar.tagline') }}

  SidebarContent(class="gap-0 px-2.5")
    //- Un solo landmark di navigazione: voci principali in alto,
    //- Preferences in fondo (spaziatore flessibile in mezzo).
    nav(:aria-label="t('sidebar.navigation')" class="flex flex-1 flex-col")
      SidebarMenu(class="gap-0.5")
        SidebarMenuItem(v-for="item in items" :key="item.key")
          SidebarMenuButton(as-child :is-active="isActive(item.to)" :class="navButtonClass")
            RouterLink(:to="item.to" :aria-current="isActive(item.to) ? 'page' : undefined")
              NebulaIcon(
                :name="item.icon"
                :size="18"
                :class="isActive(item.to) ? 'text-primary-text' : 'text-muted-foreground'"
              )
              span(class="flex-1 truncate") {{ t(`sidebar.items.${item.key}`) }}
              span(
                v-if="item.badge && item.badge.kind === 'count'"
                class="font-mono text-xs text-muted-foreground"
                :aria-label="item.badge.label"
              ) {{ item.badge.text }}
              span(
                v-else-if="item.badge && item.badge.kind === 'failed'"
                class="rounded-full bg-destructive/15 px-2 py-[3px] text-2xs font-bold text-destructive-text"
                :aria-label="item.badge.label"
              ) {{ item.badge.text }}
              span(
                v-else-if="item.badge && item.badge.kind === 'alert'"
                class="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-destructive px-[7px] text-xs font-extrabold text-destructive-foreground"
                :aria-label="item.badge.label"
              ) {{ item.badge.text }}
      div(class="min-h-6 flex-1" aria-hidden="true")
      SidebarMenu
        SidebarMenuItem
          SidebarMenuButton(as-child :is-active="isActive('/preferences')" :class="navButtonClass")
            RouterLink(to="/preferences" :aria-current="isActive('/preferences') ? 'page' : undefined")
              NebulaIcon(
                name="preferences"
                :size="18"
                :class="isActive('/preferences') ? 'text-primary-text' : 'text-muted-foreground'"
              )
              span(class="flex-1 truncate") {{ t('sidebar.items.preferences') }}

  SidebarFooter(class="gap-0 px-2.5 pt-0 pb-3.5")
    dl(class="mt-1.5 flex flex-col gap-2.5 rounded-lg bg-muted p-3.5")
      div(v-if="summary" class="flex items-center justify-between")
        dt(class="text-xs text-muted-foreground") {{ t('sidebar.uptimeLabel') }}
        dd(class="font-mono text-xs") {{ formatUptime(summary.uptimeSeconds) }}
      div(v-if="loadText" class="flex items-center justify-between")
        dt(class="text-xs text-muted-foreground") {{ t('sidebar.loadLabel') }}
        dd(class="font-mono text-xs") {{ loadText }}
      div(class="flex items-center justify-between")
        dt(class="text-xs text-muted-foreground") {{ t('sidebar.versionLabel') }}
        dd(class="font-mono text-xs") {{ appVersion }}
</template>
