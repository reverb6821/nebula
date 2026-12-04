import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import ConfirmDialog from '../ConfirmDialog.vue'

// Stesso schema delle viste (DockerView, ProcessView): l'azione in sospeso
// vive nel genitore e la chiusura del dialog la azzera.
function mountWithPending(onRun: (target: string | null) => void) {
  const Parent = defineComponent({
    setup() {
      const pending = ref<string | null>('container-1')
      const open = computed({
        get: () => pending.value !== null,
        set: (value: boolean) => { if (!value) pending.value = null },
      })
      function runConfirmed() {
        const target = pending.value
        pending.value = null
        onRun(target)
      }
      return () => h(ConfirmDialog, {
        open: open.value,
        'onUpdate:open': (value: boolean) => { open.value = value },
        title: 'Remove container?',
        description: 'This cannot be undone.',
        confirmLabel: 'Remove',
        cancelLabel: 'Cancel',
        onConfirm: runConfirmed,
      })
    },
  })
  return mount(Parent, { attachTo: document.body })
}

function findButton(label: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
  if (!button) throw new Error(`button ${label} not found`)
  return button
}

// Chiuso = contenuto rimosso o in animazione di uscita (data-state="closed"):
// jsdom non emette animationend, quindi il nodo puo' restare nel DOM.
function isDialogOpen(): boolean {
  const dialog = document.body.querySelector('[role="alertdialog"]')
  return dialog !== null && dialog.getAttribute('data-state') === 'open'
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ConfirmDialog', () => {
  it('runs the confirmed action with the pending target before closing', async () => {
    const onRun = vi.fn<(target: string | null) => void>()
    const wrapper = mountWithPending(onRun)
    await nextTick()
    expect(isDialogOpen()).toBe(true)

    findButton('Remove').click()
    await nextTick()

    expect(onRun).toHaveBeenCalledWith('container-1')
    expect(isDialogOpen()).toBe(false)
    wrapper.unmount()
  })

  it('cancel closes the dialog without running the action', async () => {
    const onRun = vi.fn<(target: string | null) => void>()
    const wrapper = mountWithPending(onRun)
    await nextTick()

    findButton('Cancel').click()
    await nextTick()

    expect(onRun).not.toHaveBeenCalled()
    expect(isDialogOpen()).toBe(false)
    wrapper.unmount()
  })
})
