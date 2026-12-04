import { ref } from 'vue'

// Stato condiviso della ricerca globale (Ctrl K): il dialog vive in
// AppShell, il campo nell'header lo apre.
const open = ref(false)

export function useGlobalSearch() {
  return {
    open,
    show: () => { open.value = true },
  }
}
