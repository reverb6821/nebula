<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { ref } from 'vue'
import { cn } from '@/lib/utils'
import { onKeyStroke } from '@vueuse/core'
import { NebulaIcon } from '@/components/brand'

// Filtro nella toolbar della pagina (anteprime "Modern"): 40px, raggio
// 12px, bianco 4%. Con `shortcut` attivo Ctrl+F porta il focus qui.
const props = withDefaults(defineProps<{
  label: string
  placeholder?: string
  shortcut?: boolean
  class?: HTMLAttributes['class']
}>(), { shortcut: true })

const model = defineModel<string>({ required: true })
const input = ref<HTMLInputElement | null>(null)

onKeyStroke('f', (event) => {
  if (!props.shortcut || !(event.ctrlKey || event.metaKey)) return
  event.preventDefault()
  input.value?.focus()
  input.value?.select()
})

defineExpose({ focus: () => input.value?.focus() })
</script>

<template lang="pug">
label(:class="cn('flex min-h-10 items-center gap-2.5 rounded-md bg-white/4 px-3.5 text-muted-foreground focus-within:ring-3 focus-within:ring-ring/50', props.class)")
  NebulaIcon(name="filter" :size="16")
  span(class="sr-only") {{ label }}
  input(
    ref="input"
    v-model="model"
    type="search"
    :placeholder="placeholder"
    :aria-keyshortcuts="shortcut ? 'Control+F' : undefined"
    class="min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
  )
</template>
