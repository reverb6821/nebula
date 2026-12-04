<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DockerContainer, DockerImage } from '@/types/docker'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ListRow } from '@/components/shared'
import { NebulaIcon } from '@/components/brand'
import { formatImageDate, formatImageSize, splitRepoTag } from '../utils/format'

// Riga immagine (source/Docker.dc.html): repo:tag (tag in accento), badge
// "used by", ID e data mono, barra ambra = quota sullo spazio totale,
// dimensione, delete (disabilitato se usata da un container).
const props = defineProps<{
  image: DockerImage
  usedBy: DockerContainer[]
  pending: boolean
  totalSize: number
}>()

const emit = defineEmits<{ delete: [] }>()

const { t } = useI18n()

const ref = computed(() => splitRepoTag(props.image.repoTags[0]))
const shortId = computed(() => props.image.id.replace(/^sha256:/, '').slice(0, 12))
const inUse = computed(() => props.usedBy.length > 0)
const firstUser = computed(() => props.usedBy[0]?.name ?? '')
const share = computed(() => (props.totalSize > 0 ? (props.image.size / props.totalSize) * 100 : 0))

const iconButton = 'inline-flex size-10 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-white/7 disabled:opacity-40'
</script>

<template lang="pug">
ListRow
  span(class="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-white/5 text-subtle-foreground")
    NebulaIcon(name="images" :size="18")
  div(class="flex min-w-0 flex-[1_1_260px] flex-col gap-1")
    span(class="flex flex-wrap items-center gap-2")
      span(class="font-mono font-semibold break-all")
        | {{ ref.repo }}
        span(class="text-primary-text") :{{ ref.tag }}
      span(
        v-if="inUse"
        class="rounded-full bg-white/6 px-[9px] py-[3px] text-2xs font-bold text-subtle-foreground"
      ) {{ t('docker.inUseBy', { name: firstUser }) }}
    span(class="font-mono text-xs text-muted-foreground") {{ shortId }} · {{ formatImageDate(image.created) }}
  span(class="flex min-w-40 flex-[0_1_240px] items-center gap-3")
    span(class="h-1.5 flex-1 rounded-full bg-white/5" aria-hidden="true")
      span(class="block h-full min-w-1 rounded-full bg-caution" :style="{ width: `${share}%` }")
    span(class="w-[76px] text-right font-mono font-semibold") {{ formatImageSize(image.size) }}
  Tooltip(v-if="inUse")
    TooltipTrigger(as-child)
      span(tabindex="0" class="inline-flex")
        button(
          type="button"
          :class="[iconButton, 'text-muted-foreground']"
          disabled
          :aria-label="t('docker.deleteImage', { name: image.repoTags[0] ?? shortId })"
        )
          NebulaIcon(name="delete" :size="16")
    TooltipContent {{ t('docker.imageInUseHint') }}
  button(
    v-else
    type="button"
    :class="[iconButton, 'text-destructive-icon']"
    :disabled="pending"
    :aria-label="t('docker.deleteImage', { name: image.repoTags[0] ?? shortId })"
    @click="emit('delete')"
  )
    NebulaIcon(name="delete" :size="16")
</template>
