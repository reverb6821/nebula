<script setup lang="ts">
// Barra azioni flottante (DESIGN.md §5): sticky in fondo alla colonna,
// centrata, pillola bg-popover con ombra. Il contenuto arriva dallo slot.
defineProps<{ label: string }>()
</script>

<template lang="pug">
div(
  role="toolbar"
  :aria-label="label"
  class="sticky bottom-2.5 z-20 flex flex-wrap items-center gap-2 self-center rounded-full border border-white/10 bg-popover py-2 pr-2 pl-[18px] shadow-[0_16px_40px_#00000080]"
)
  slot
</template>
