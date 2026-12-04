<script setup lang="ts">
import { PrefGroup, PrefRow } from '@/components/shared'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'
import { Check } from '@lucide/vue'
import { useSettingsStore, type AccentColor, type FontSize, type LineHeight } from '@/modules/settings/store'
import SettingsButtonGroup from '@/modules/settings/components/SettingsButtonGroup.vue'

const { t } = useI18n()
const settings = useSettingsStore()
const s = computed(() => settings.state)

// Colori dei campioni: stessi valori di --primary per ogni [data-accent].
const accentOptions = computed<{ value: AccentColor; label: string; color: string }[]>(() => [
  { value: 'lavender', label: t('settings.accentLavender'), color: '#7b8cff' },
  { value: 'blue',     label: t('settings.accentBlue'),     color: '#3584e4' },
  { value: 'violet',   label: t('settings.accentViolet'),   color: '#c061cb' },
  { value: 'green',    label: t('settings.accentGreen'),    color: '#2ec27e' },
  { value: 'orange',   label: t('settings.accentOrange'),   color: '#ffa348' },
])

const fontSizeOptions = computed<{ value: FontSize; label: string }[]>(() => [
  { value: 'sm',   label: t('settings.fontSizeSmall')   },
  { value: 'base', label: t('settings.fontSizeDefault') },
  { value: 'lg',   label: t('settings.fontSizeLarge')   },
  { value: 'xl',   label: t('settings.fontSizeXL')      },
])

const lineHeightOptions = computed<{ value: LineHeight; label: string }[]>(() => [
  { value: 'normal',  label: t('settings.lineHeightNormal')  },
  { value: 'relaxed', label: t('settings.lineHeightRelaxed') },
  { value: 'loose',   label: t('settings.lineHeightLoose')   },
])

function onAccent(value: unknown) {
  const match = accentOptions.value.find((option) => option.value === value)
  if (match) settings.set('accent', match.value)
}
</script>

<template lang="pug">
PrefGroup(:title="t('settings.sectionAppearance')")
  PrefRow(:label="t('settings.accentColor')" :hint="t('settings.accentColorHint')")
    template(#default="{ labelId }")
      RadioGroupRoot(
        :model-value="s.accent"
        :aria-labelledby="labelId"
        orientation="horizontal"
        class="flex gap-1"
        @update:model-value="onAccent"
      )
        RadioGroupItem(
          v-for="option in accentOptions"
          :key="option.value"
          :value="option.value"
          :aria-label="option.label"
          class="group inline-flex size-10 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        )
          span(
            class="inline-flex size-[30px] items-center justify-center rounded-full group-data-[state=checked]:shadow-[0_0_0_3px_var(--card),0_0_0_5px_var(--swatch)]"
            :style="{ background: option.color, '--swatch': option.color }"
          )
            Check(class="hidden size-3.5 text-[#0d0f2a] group-data-[state=checked]:block" :stroke-width="3" aria-hidden="true")

  PrefRow(:label="t('settings.fontSize')")
    template(#default="{ labelId }")
      SettingsButtonGroup(
        :options="fontSizeOptions"
        :model-value="s.fontSize"
        :aria-labelledby="labelId"
        @update:model-value="settings.set('fontSize', $event)"
      )

  PrefRow(:label="t('settings.lineHeight')")
    template(#default="{ labelId }")
      SettingsButtonGroup(
        :options="lineHeightOptions"
        :model-value="s.lineHeight"
        :aria-labelledby="labelId"
        @update:model-value="settings.set('lineHeight', $event)"
      )
</template>
