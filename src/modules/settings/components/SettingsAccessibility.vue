<script setup lang="ts">
import { PrefGroup, PrefRow } from '@/components/shared'
import { useI18n } from 'vue-i18n'
import { Switch } from '@/components/ui/switch'
import { useSettingsStore } from '@/modules/settings/store'

const { t } = useI18n()
const settings = useSettingsStore()
</script>

<template lang="pug">
PrefGroup(:title="t('settings.sectionAccessibility')")
  PrefRow(:label="t('settings.reducedMotion')" :hint="t('settings.reducedMotionHint')")
    template(#default="{ labelId }")
      Switch(
        :model-value="settings.state.reducedMotion"
        :aria-labelledby="labelId"
        @update:model-value="settings.set('reducedMotion', $event)"
      )
  PrefRow(:label="t('settings.highContrast')" :hint="t('settings.highContrastHint')")
    template(#default="{ labelId }")
      Switch(
        :model-value="settings.state.highContrast"
        :aria-labelledby="labelId"
        @update:model-value="settings.set('highContrast', $event)"
      )
</template>
