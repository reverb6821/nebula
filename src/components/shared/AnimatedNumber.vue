<script setup lang="ts">
import { useTweened } from '@/composables/useTweened'

// Passa allo slot il valore che scorre verso `value` (useTweened). Il
// valore animato cambia a ogni frame: tenerlo qui dentro fa ridisegnare
// solo lo slot, non l'intera vista che lo usa (e i grafici che contiene).
const props = defineProps<{ value: number }>()

defineSlots<{ default(props: { value: number }): unknown }>()

const shown = useTweened(() => props.value)
</script>

<template lang="pug">
slot(:value="shown")
</template>
