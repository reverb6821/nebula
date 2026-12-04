<script setup lang="ts">
import { useId } from 'vue'

// Riga preferenza: label 500 + hint 13px a sinistra, controllo a destra.
// Lo slot riceve labelId per collegare il controllo (aria-labelledby).
defineProps<{
  label: string
  hint?: string
}>()

const labelId = `pref-row-${useId()}`
</script>

<template lang="pug">
div(class="flex min-h-16 flex-wrap items-center gap-3.5 rounded-lg px-3.5 py-3")
  div(class="flex min-w-0 flex-[1_1_240px] flex-col gap-[3px]")
    span(:id="labelId" class="font-medium") {{ label }}
    span(v-if="hint" class="text-13 text-muted-foreground") {{ hint }}
  slot(:label-id="labelId")
</template>
