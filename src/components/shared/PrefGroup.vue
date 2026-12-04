<script setup lang="ts">
import { useId } from 'vue'

// Gruppo preferenze (DESIGN.md §4 Preferences): card con titolo 15px
// dentro la card, righe PrefRow da 64px.
defineProps<{ title: string; id?: string }>()

const titleId = `pref-group-${useId()}`
</script>

<template lang="pug">
section(
  :id="id"
  :aria-labelledby="titleId"
  class="flex scroll-mt-2.5 flex-col gap-0.5 rounded-xl border border-border bg-card p-2.5"
)
  h2(:id="titleId" class="px-3.5 pt-3 pb-2 text-15 font-semibold") {{ title }}
  slot
</template>
