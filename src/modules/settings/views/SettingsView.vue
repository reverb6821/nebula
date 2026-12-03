<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight, ExternalLink } from '@lucide/vue'
import { ConfirmDialog, PrefGroup } from '@/components/shared'
import { NebulaIcon, NebulaLogo } from '@/components/brand'
import { usePageHeader } from '@/composables/usePageHeader'
import { useSettingsStore } from '@/modules/settings/store'
import SettingsLanguage from '../components/SettingsLanguage.vue'
import SettingsAppearance from '../components/SettingsAppearance.vue'
import SettingsFont from '../components/SettingsFont.vue'
import SettingsAccessibility from '../components/SettingsAccessibility.vue'
import SettingsNotifications from '../components/SettingsNotifications.vue'
import { appVersion } from '@/lib/platform'
import { REPOSITORY_URL } from '../utils/privacy'

const { t } = useI18n()
const settings = useSettingsStore()
const { setHeader, clearHeader } = usePageHeader()

const resetOpen = ref(false)

// Righe About verso la pagina Privacy & security (sezioni con ancora).
const privacyLinks = [
  { key: 'privacy', to: '/preferences/privacy' },
  { key: 'license', to: '/preferences/privacy#license' },
  { key: 'security', to: '/preferences/privacy#security' },
] as const

// Link esterni spostati qui dal vecchio footer dell'app.
const links = [
  { key: 'repository', href: REPOSITORY_URL },
  { key: 'mastodon', href: 'https://mastodon.uno/@reverb6821' },
] as const

onMounted(() => {
  setHeader({
    title: t('settings.title'),
    subtitle: t('settings.subtitle'),
    toolsComponent: null,
  })
})
onUnmounted(clearHeader)
</script>

<template lang="pug">
//- Preferences "Modern" (design/nebula-handoff/source/Settings.dc.html)
div(class="flex w-full max-w-[820px] flex-col gap-2.5 pb-6")
  SettingsAppearance
  SettingsFont
  SettingsLanguage
  SettingsAccessibility
  SettingsNotifications

  PrefGroup(:title="t('settings.sectionAbout')")
    div(class="flex min-h-16 items-center gap-3.5 rounded-lg px-3.5 py-3")
      NebulaLogo(:size="40")
      span(class="flex flex-col gap-0.5")
        span(class="font-semibold") Nebula Dock
        span(class="font-mono text-xs text-muted-foreground") {{ t('settings.versionValue', { version: appVersion }) }}
    RouterLink(
      v-for="link in privacyLinks"
      :key="link.key"
      :to="link.to"
      class="flex min-h-16 items-center gap-3.5 rounded-lg px-3.5 py-3 transition-colors hover:bg-white/3"
    )
      span(class="flex min-w-0 flex-[1_1_240px] flex-col gap-[3px]")
        span(class="font-medium") {{ t(`settings.about.${link.key}`) }}
        span(class="text-13 text-muted-foreground") {{ t(`settings.about.${link.key}Hint`) }}
      ChevronRight(class="size-4 text-muted-foreground" :stroke-width="1.5" aria-hidden="true")
    a(
      v-for="link in links"
      :key="link.key"
      :href="link.href"
      target="_blank"
      rel="noopener noreferrer"
      class="flex min-h-16 items-center gap-3.5 rounded-lg px-3.5 py-3 transition-colors hover:bg-white/3"
    )
      span(class="flex-1 font-medium") {{ t(`footer.${link.key}`) }}
      ExternalLink(class="size-4 text-muted-foreground" :stroke-width="1.5" aria-hidden="true")

  div(class="flex justify-end pt-1.5")
    button(
      type="button"
      class="inline-flex min-h-10 items-center gap-2 rounded-full bg-destructive/12 px-4 text-sm font-semibold text-destructive-text transition-colors hover:bg-destructive/18"
      @click="resetOpen = true"
    )
      NebulaIcon(name="restart" :size="16")
      | {{ t('settings.resetToDefaults') }}

  ConfirmDialog(
    v-model:open="resetOpen"
    :title="t('settings.resetConfirmTitle')"
    :description="t('settings.resetConfirmDescription')"
    :confirm-label="t('settings.resetToDefaults')"
    :cancel-label="t('common.cancel')"
    @confirm="settings.reset()"
  )
</template>
