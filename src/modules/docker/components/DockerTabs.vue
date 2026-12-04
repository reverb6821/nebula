<script setup lang="ts">
import { NebulaIcon } from '@/components/brand'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

// Tabs a pillola Containers / Images accanto al titolo nell'header (dumb:
// pilotato da props via usePageHeader.titleProps).
type DockerTab = 'containers' | 'images'

defineProps<{
  modelValue: DockerTab
  containersLabel: string
  imagesLabel: string
  label: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: DockerTab] }>()

function onUpdate(value: string | number) {
  if (value === 'containers' || value === 'images') emit('update:modelValue', value)
}
</script>

<template lang="pug">
Tabs(:model-value="modelValue" @update:model-value="onUpdate")
  TabsList(:aria-label="label" class="h-auto gap-0.5 rounded-full border border-white/7 bg-card p-1")
    TabsTrigger(
      value="containers"
      class="min-h-9 flex-none gap-2 rounded-full border-0 px-3.5 text-13 font-semibold text-[#b4b4c2] hover:text-white data-[state=active]:bg-white/12 data-[state=active]:text-white data-[state=active]:shadow-none dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-white/12 dark:data-[state=active]:text-white"
    )
      NebulaIcon(name="containers" :size="16")
      | {{ containersLabel }}
    TabsTrigger(
      value="images"
      class="min-h-9 flex-none gap-2 rounded-full border-0 px-3.5 text-13 font-semibold text-[#b4b4c2] hover:text-white data-[state=active]:bg-white/12 data-[state=active]:text-white data-[state=active]:shadow-none dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-white/12 dark:data-[state=active]:text-white"
    )
      NebulaIcon(name="images" :size="16")
      | {{ imagesLabel }}
</template>
