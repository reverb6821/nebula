<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { ShieldAlert, ShieldCheck } from '@lucide/vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ListRow } from '@/components/shared'
import { NebulaIcon, type NebulaIconName } from '@/components/brand'
import { usePageHeader } from '@/composables/usePageHeader'
import { appVersion } from '@/lib/platform'
import {
  ALERT_EXPORT_PATH,
  LICENSE_NAME,
  PREFERENCES_PATH,
  PRIVACY_LAST_UPDATED,
  REPOSITORY_URL,
  SECURITY_CONTACT,
} from '../utils/privacy'
// Testo della licenza incluso nel bundle: l'app non usa la rete.
import licenseText from '../../../../LICENSE?raw'

// Privacy & security (design/nebula-handoff/source/Privacy.dc.html),
// pagina figlia di Preferences: in sidebar resta attiva Preferences.

type Tone = 'info' | 'neutral' | 'ok' | 'warn' | 'bad'

interface InfoRow {
  key: string
  icon: NebulaIconName
  tone: Tone
}

const { t } = useI18n()
const route = useRoute()
const { setHeader, clearHeader } = usePageHeader()

const toneClass: Record<Tone, string> = {
  info: 'bg-primary/14 text-primary-text',
  neutral: 'bg-white/5 text-subtle-foreground',
  ok: 'bg-success/12 text-success',
  warn: 'bg-warning/12 text-warning-text',
  bad: 'bg-destructive/12 text-destructive-icon',
}

// Contenuti allineati a PRIVACY.md: aggiornare entrambi insieme.
const reads: InfoRow[] = [
  { key: 'readsProcesses', icon: 'processes', tone: 'info' },
  { key: 'readsServices', icon: 'services', tone: 'info' },
  { key: 'readsDocker', icon: 'containers', tone: 'info' },
  { key: 'readsResources', icon: 'cpu', tone: 'info' },
  { key: 'readsSensors', icon: 'disk', tone: 'info' },
  { key: 'readsSession', icon: 'terminal', tone: 'info' },
]

const notRead: InfoRow[] = [
  { key: 'notFiles', icon: 'check', tone: 'ok' },
  { key: 'notBrowser', icon: 'check', tone: 'ok' },
  { key: 'notTraffic', icon: 'check', tone: 'ok' },
  { key: 'notLogs', icon: 'check', tone: 'ok' },
  { key: 'notInput', icon: 'check', tone: 'ok' },
]

// Gli alert restano in memoria: non c'e' uno storico su disco.
const stored: InfoRow[] = [
  { key: 'storedPreferences', icon: 'preferences', tone: 'neutral' },
  { key: 'storedExport', icon: 'pull', tone: 'neutral' },
  { key: 'storedNothing', icon: 'check', tone: 'ok' },
]

const network: InfoRow[] = [
  { key: 'networkNever', icon: 'network', tone: 'ok' },
  { key: 'networkActions', icon: 'pull', tone: 'warn' },
  { key: 'networkLinks', icon: 'search', tone: 'neutral' },
]

const permissions: InfoRow[] = [
  { key: 'permEnding', icon: 'delete', tone: 'bad' },
  { key: 'permServices', icon: 'services', tone: 'bad' },
  { key: 'permRemoving', icon: 'containers', tone: 'bad' },
  { key: 'permDocker', icon: 'warning', tone: 'warn' },
  { key: 'permSafeguards', icon: 'check', tone: 'ok' },
]

const openSource: InfoRow[] = [
  { key: 'openSourceCode', icon: 'terminal', tone: 'info' },
  { key: 'openSourceUse', icon: 'boot', tone: 'neutral' },
]

const affiliation: InfoRow[] = [
  { key: 'affiliationDocker', icon: 'containers', tone: 'neutral' },
  { key: 'affiliationOthers', icon: 'check', tone: 'neutral' },
]

const sections = computed(() => [
  { id: 'reads', title: t('privacy.readsTitle'), intro: t('privacy.readsIntro'), rows: reads },
  { id: 'not-read', title: t('privacy.notReadTitle'), intro: null, rows: notRead },
  { id: 'stored', title: t('privacy.storedTitle'), intro: null, rows: stored },
  { id: 'network', title: t('privacy.networkTitle'), intro: null, rows: network },
  { id: 'permissions', title: t('privacy.permissionsTitle'), intro: t('privacy.permissionsIntro'), rows: permissions },
  { id: 'open-source', title: t('privacy.openSourceTitle'), intro: null, rows: openSource },
])

// ─── Licenza e contatto ─────────────────────────────────────────────────────

const licenseOpen = ref(false)
const copied = ref(false)

async function copyContact() {
  if (!SECURITY_CONTACT) return
  try {
    await navigator.clipboard.writeText(SECURITY_CONTACT)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    // Appunti non disponibili: il contatto resta leggibile nella pagina.
  }
}

// ─── Ancore (#license, #security) ───────────────────────────────────────────
// Il contenuto scorre dentro <main>, non nella finestra: lo scroll del
// router non basta, quindi si porta in vista la sezione a mano.

function scrollToHash(hash: string) {
  if (!hash) return
  void nextTick(() => {
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  })
}

onMounted(() => {
  setHeader({
    title: t('privacy.title'),
    subtitle: t('privacy.subtitle'),
    back: { to: '/preferences', label: t('settings.title') },
    search: false,
    toolsComponent: null,
  })
  scrollToHash(route.hash)
})
watch(() => route.hash, scrollToHash)
onUnmounted(clearHeader)

const placeholder = 'rounded-[8px] border border-dashed border-warning/40 bg-warning/10 px-2 py-0.5 font-mono text-xs whitespace-nowrap text-warning-text'
</script>

<template lang="pug">
div(class="flex w-full max-w-[880px] flex-col gap-2.5")
  //- Riepilogo
  section(
    :aria-label="t('privacy.summaryLabel')"
    class="flex flex-wrap items-center gap-[22px] rounded-xl border border-success/15 bg-[linear-gradient(135deg,rgb(126_226_168/0.08),var(--card)_55%)] px-7 py-[26px]"
  )
    span(class="inline-flex size-16 shrink-0 items-center justify-center rounded-[20px] bg-success/12 text-success")
      ShieldCheck(class="size-8" :stroke-width="1.5" aria-hidden="true")
    div(class="flex min-w-0 flex-[1_1_360px] flex-col gap-1.5")
      h2(class="text-xl font-bold tracking-[-0.01em]") {{ t('privacy.summaryTitle') }}
      p(class="leading-[1.55] text-pretty text-subtle-foreground") {{ t('privacy.summaryText') }}
    div(class="flex flex-wrap gap-1.5")
      span(class="rounded-full bg-success/12 px-3 py-1.5 text-xs font-bold text-success") {{ t('privacy.noTelemetry') }}
      span(class="rounded-full bg-success/12 px-3 py-1.5 text-xs font-bold text-success") {{ t('privacy.offline') }}
      span(class="rounded-full bg-success/12 px-3 py-1.5 text-xs font-bold text-success") {{ t('privacy.openSourcePill') }}

  //- Sezioni informative
  section(
    v-for="section in sections"
    :id="section.id"
    :key="section.id"
    :aria-labelledby="`${section.id}-h`"
    class="flex scroll-mt-2.5 flex-col gap-2 rounded-xl border border-border bg-card p-[18px]"
  )
    h2(:id="`${section.id}-h`" class="px-1.5 pt-1 text-15 font-semibold") {{ section.title }}
    p(v-if="section.intro" class="px-1.5 text-13 text-muted-foreground") {{ section.intro }}
    div(class="mt-1.5 flex flex-col gap-1.5")
      ListRow(v-for="row in section.rows" :key="row.key" class="flex-nowrap items-start")
        span(class="inline-flex size-10 shrink-0 items-center justify-center rounded-md" :class="toneClass[row.tone]")
          NebulaIcon(:name="row.icon" :size="18")
        div(class="flex min-w-0 flex-1 flex-col gap-1 pt-px")
          span(class="font-semibold") {{ t(`privacy.${row.key}`) }}
          i18n-t(
            :keypath="`privacy.${row.key}Text`"
            tag="span"
            class="text-13 leading-[1.55] text-pretty text-[#b4b4c2]"
          )
            template(#path)
              span(class="font-mono text-xs text-subtle-foreground") {{ PREFERENCES_PATH }}
            template(#exportPath)
              span(class="font-mono text-xs text-subtle-foreground") {{ ALERT_EXPORT_PATH }}
            template(#docker)
              span(class="font-mono") docker.io
            template(#ghcr)
              span(class="font-mono") ghcr.io
            template(#group)
              span(class="font-mono") docker
            template(#ps)
              span(class="font-mono") ps
            template(#systemctl)
              span(class="font-mono") systemctl
            template(#proc)
              span(class="font-mono") /proc
            template(#df)
              span(class="font-mono") df
            template(#sensors)
              span(class="font-mono") lm-sensors
            template(#nvidia)
              span(class="font-mono") nvidia-smi
            template(#license)
              span(class="font-mono") {{ LICENSE_NAME }}
            template(#repo)
              span(class="font-mono text-xs break-all text-subtle-foreground") {{ REPOSITORY_URL }}

  //- Disclaimer e licenza
  section(
    id="license"
    aria-labelledby="license-h"
    class="flex scroll-mt-2.5 flex-col gap-3.5 rounded-xl border border-border bg-card px-[26px] py-6"
  )
    h2(id="license-h" class="text-15 font-semibold") {{ t('privacy.disclaimerTitle') }}
    p(class="leading-[1.6] text-pretty text-subtle-foreground") {{ t('privacy.disclaimerText') }}
    ListRow
      span(class="flex min-w-0 flex-[1_1_240px] flex-col gap-1")
        span(class="font-semibold") {{ t('privacy.license') }}
        span(class="font-mono text-13 text-subtle-foreground") {{ LICENSE_NAME }}
      button(
        type="button"
        class="inline-flex min-h-9 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-semibold hover:bg-white/12"
        @click="licenseOpen = true"
      )
        NebulaIcon(name="journal" :size="16")
        | {{ t('privacy.viewLicense') }}

  //- Nessuna affiliazione
  section(
    id="affiliation"
    aria-labelledby="affiliation-h"
    class="flex scroll-mt-2.5 flex-col gap-2 rounded-xl border border-border bg-card p-[18px]"
  )
    h2(id="affiliation-h" class="px-1.5 pt-1 text-15 font-semibold") {{ t('privacy.affiliationTitle') }}
    div(class="mt-1.5 flex flex-col gap-1.5")
      ListRow(v-for="row in affiliation" :key="row.key" class="flex-nowrap items-start")
        span(class="inline-flex size-10 shrink-0 items-center justify-center rounded-md" :class="toneClass[row.tone]")
          NebulaIcon(:name="row.icon" :size="18")
        div(class="flex min-w-0 flex-1 flex-col gap-1 pt-px")
          span(class="font-semibold") {{ t(`privacy.${row.key}`) }}
          span(class="text-13 leading-[1.55] text-pretty text-[#b4b4c2]") {{ t(`privacy.${row.key}Text`) }}

  //- Segnalazione di sicurezza
  section(
    id="security"
    aria-labelledby="security-h"
    class="flex scroll-mt-2.5 flex-wrap items-center gap-[18px] rounded-xl border border-border bg-card px-[26px] py-6"
  )
    span(class="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/14 text-primary-text")
      ShieldAlert(class="size-[18px]" :stroke-width="1.5" aria-hidden="true")
    div(class="flex min-w-0 flex-[1_1_320px] flex-col gap-1")
      h2(id="security-h" class="text-15 font-semibold") {{ t('privacy.securityTitle') }}
      span(class="text-13 leading-[1.55] text-[#b4b4c2]")
        | {{ t('privacy.securityText') }}
        |
        span(v-if="SECURITY_CONTACT" class="font-mono text-xs text-subtle-foreground") {{ SECURITY_CONTACT }}
        span(v-else :class="placeholder") {{ t('privacy.contactPlaceholder') }}
    button(
      type="button"
      class="inline-flex min-h-10 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      :disabled="!SECURITY_CONTACT"
      @click="copyContact"
    ) {{ copied ? t('privacy.contactCopied') : t('privacy.copyContact') }}

  p(class="px-2 pt-1.5 pb-6 text-xs text-muted-foreground")
    i18n-t(keypath="privacy.lastUpdated" tag="span")
      template(#date)
        span(v-if="PRIVACY_LAST_UPDATED") {{ PRIVACY_LAST_UPDATED }}
        span(v-else :class="placeholder") {{ t('privacy.datePlaceholder') }}
      template(#version)
        span {{ appVersion }}

  Dialog(v-model:open="licenseOpen")
    DialogContent(class="max-h-[80vh] overflow-hidden rounded-xl border-border bg-popover sm:max-w-2xl")
      DialogHeader
        DialogTitle {{ t('privacy.licenseDialogTitle') }}
        DialogDescription {{ t('privacy.licenseDialogDescription') }}
      pre(class="max-h-[60vh] overflow-auto rounded-lg bg-muted p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-subtle-foreground") {{ licenseText }}
</template>
