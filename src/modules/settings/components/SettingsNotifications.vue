<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PrefGroup, PrefRow } from '@/components/shared'
import { Switch } from '@/components/ui/switch'
import { NebulaIcon } from '@/components/brand'
import {
  BACKGROUND_CHECK_SECONDS,
  useSettingsStore,
  type NotificationLevel,
} from '@/modules/settings/store'
import { sendTestNotification } from '@/modules/alerts/composables/useAlertNotifications'
import SettingsButtonGroup from '@/modules/settings/components/SettingsButtonGroup.vue'

// Gruppo Notifiche: attivazione, livello, avvisi risolti, cadenza del
// controllo in background e notifica di prova.
const { t } = useI18n()
const settings = useSettingsStore()
const s = computed(() => settings.state)

const levelOptions = computed<{ value: NotificationLevel; label: string }[]>(() => [
  { value: 'all', label: t('settings.notificationLevelAll') },
  { value: 'critical', label: t('settings.notificationLevelCritical') },
])

// Il gruppo di pulsanti lavora con stringhe: si converte al salvataggio.
const intervalOptions = computed(() =>
  BACKGROUND_CHECK_SECONDS.map((n) => ({ value: String(n), label: t('settings.backgroundCheckValue', { n }) })),
)

function onInterval(value: string) {
  const seconds = BACKGROUND_CHECK_SECONDS.find((n) => String(n) === value)
  if (seconds !== undefined) settings.set('backgroundCheckSeconds', seconds)
}

const testing = ref(false)

async function sendTest() {
  testing.value = true
  try {
    await sendTestNotification()
  } finally {
    testing.value = false
  }
}
</script>

<template lang="pug">
PrefGroup(:title="t('settings.sectionNotifications')")
  PrefRow(:label="t('settings.notificationsEnabled')" :hint="t('settings.notificationsEnabledHint')")
    template(#default="{ labelId }")
      Switch(
        :model-value="s.notificationsEnabled"
        :aria-labelledby="labelId"
        @update:model-value="settings.set('notificationsEnabled', $event)"
      )
  template(v-if="s.notificationsEnabled")
    PrefRow(:label="t('settings.notificationLevel')")
      template(#default="{ labelId }")
        SettingsButtonGroup(
          :options="levelOptions"
          :model-value="s.notificationLevel"
          :aria-labelledby="labelId"
          @update:model-value="settings.set('notificationLevel', $event)"
        )
    PrefRow(:label="t('settings.notifyResolved')" :hint="t('settings.notifyResolvedHint')")
      template(#default="{ labelId }")
        Switch(
          :model-value="s.notifyResolved"
          :aria-labelledby="labelId"
          @update:model-value="settings.set('notifyResolved', $event)"
        )
    PrefRow(:label="t('settings.testNotificationLabel')" :hint="t('settings.testNotificationHint')")
      button(
        type="button"
        class="inline-flex min-h-9 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-semibold hover:bg-white/12 disabled:opacity-50"
        :disabled="testing"
        @click="sendTest"
      )
        NebulaIcon(name="alerts" :size="16")
        | {{ t('settings.testNotificationSend') }}
  PrefRow(:label="t('settings.backgroundCheck')" :hint="t('settings.backgroundCheckHint')")
    template(#default="{ labelId }")
      SettingsButtonGroup(
        :options="intervalOptions"
        :model-value="String(s.backgroundCheckSeconds)"
        :aria-labelledby="labelId"
        @update:model-value="onInterval"
      )
</template>
