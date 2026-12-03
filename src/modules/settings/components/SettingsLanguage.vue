<script setup lang="ts">
import { PrefGroup, PrefRow } from '@/components/shared'
import { useI18n } from 'vue-i18n'
import { availableLocales, setLocale, type LocaleCode } from '@/i18n'
import type { AcceptableValue } from 'reka-ui'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const { t, locale } = useI18n()

function onLocaleChange(value: AcceptableValue) {
  if (typeof value === 'string') setLocale(value as LocaleCode)
}
</script>

<template lang="pug">
PrefGroup(:title="t('settings.sectionLanguage')")
  PrefRow(:label="t('settings.interfaceLanguage')" :hint="t('settings.languageHint')")
    template(#default="{ labelId }")
      Select(:model-value="locale" @update:model-value="onLocaleChange")
        SelectTrigger(:aria-labelledby="labelId" class="min-h-10 w-48 rounded-md border-0 bg-white/7 px-3.5 font-medium hover:bg-white/12 dark:bg-white/7 dark:hover:bg-white/12")
          SelectValue
        SelectContent(class="rounded-md border-border bg-popover")
          SelectItem(
            v-for="loc in availableLocales"
            :key="loc.code"
            :value="loc.code"
            class="rounded-sm text-foreground focus:bg-accent focus:text-foreground"
          ) {{ loc.label }}
</template>