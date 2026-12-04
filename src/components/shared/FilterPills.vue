<script setup lang="ts" generic="T extends string">
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

export interface FilterPill<V extends string = string> {
  value: V
  label: string
  count?: number | string
  // destructive: etichetta e conteggio rossi tenui (es. "Failed")
  tone?: 'default' | 'destructive'
}

// Gruppo di pillole (DESIGN.md §5 FilterPills): contenitore bianco 4%,
// selezionata bianco 12%. type="single" restituisce un valore, "multiple"
// un array. Dumb: props in, eventi out. aria-pressed viene da ToggleGroup.
const props = withDefaults(defineProps<{
  items: FilterPill<T>[]
  modelValue: T | T[]
  type?: 'single' | 'multiple'
  label: string
  size?: 'sm' | 'md'
}>(), { type: 'single', size: 'sm' })

const emit = defineEmits<{ 'update:modelValue': [value: T | T[]] }>()

function onUpdate(value: unknown) {
  if (props.type === 'single') {
    // Una pillola resta sempre selezionata: niente deselezione.
    if (typeof value === 'string' && value) emit('update:modelValue', value as T)
    return
  }
  emit('update:modelValue', (Array.isArray(value) ? value : []) as T[])
}
</script>

<template lang="pug">
ToggleGroup(
  :type="type"
  :model-value="modelValue"
  :aria-label="label"
  class="flex w-fit flex-wrap gap-0.5 rounded-full bg-white/4 p-[3px]"
  @update:model-value="onUpdate"
)
  ToggleGroupItem(
    v-for="item in items"
    :key="item.value"
    :value="item.value"
    :class="cn('h-auto gap-1.5 rounded-full! border-0 bg-transparent px-3.5 text-13 font-semibold text-[#b4b4c2] shadow-none hover:bg-white/7 hover:text-white data-[state=on]:bg-white/12 data-[state=on]:text-white', size === 'md' ? 'min-h-9' : 'min-h-8', item.tone === 'destructive' && 'text-destructive-text hover:text-destructive-text data-[state=on]:text-destructive-text')"
  )
    | {{ item.label }}
    span(
      v-if="item.count !== undefined && item.count !== ''"
      class="font-mono text-xs"
      :class="item.tone === 'destructive' ? 'text-destructive-text' : 'text-muted-foreground'"
    ) {{ item.count }}
</template>
