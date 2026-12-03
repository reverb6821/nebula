<script setup lang="ts">
import logoUrl from './nebula-app-icon.svg'

withDefaults(defineProps<{ size?: number | string }>(), { size: 32 })
</script>

<template lang="pug">
img(:src="logoUrl" :width="size" :height="size" alt="" aria-hidden="true")
</template>
