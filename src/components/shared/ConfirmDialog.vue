<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button, buttonVariants } from '@/components/ui/button'

// Conferma per azioni distruttive (End process, Remove container, Delete image).
defineProps<{
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
}>()

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [] }>()

// Niente AlertDialogAction: chiude il dialog nel proprio onClick prima di
// eseguire il nostro, quindi il genitore azzerava l'azione in sospeso (via
// v-model:open) prima di ricevere `confirm` e non succedeva nulla.
// Qui `confirm` parte prima, poi il dialog si chiude.
function confirm() {
  emit('confirm')
  open.value = false
}
</script>

<template lang="pug">
AlertDialog(v-model:open="open")
  AlertDialogContent(class="rounded-lg border-border bg-popover")
    AlertDialogHeader
      AlertDialogTitle {{ title }}
      AlertDialogDescription {{ description }}
    AlertDialogFooter
      AlertDialogCancel(:class="buttonVariants({ variant: 'secondary' })") {{ cancelLabel }}
      Button(variant="destructive" @click="confirm") {{ confirmLabel }}
</template>
