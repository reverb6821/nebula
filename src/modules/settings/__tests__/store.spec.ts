import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'

// Mock di @/lib/storage: l'unica dipendenza di persistenza dello store.
// Cosi' i test controllano letture/scritture senza toccare localStorage
// ne' il plugin-store di Tauri.
vi.mock('@/lib/storage', () => ({
  storage: {
    getData: vi.fn<typeof import('@/lib/storage')['storage']['getData']>(),
    // Default: si comporta come la vera API (async, risolve). vi.clearAllMocks()
    // in beforeEach pulisce solo le chiamate registrate (mock.calls/results),
    // NON l'implementazione impostata qui — quindi questo default resta
    // valido per tutti i test, a meno che un singolo test non lo sovrascriva
    // esplicitamente con mockRejectedValue/mockResolvedValueOnce.
    setData: vi.fn<typeof import('@/lib/storage')['storage']['setData']>().mockResolvedValue(undefined),
  },
}))

import { storage } from '@/lib/storage'
import { useSettingsStore, applyToDOM } from '../store'

const mockGetData = vi.mocked(storage.getData)
const mockSetData = vi.mocked(storage.setData)

describe('useSettingsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    document.documentElement.className = ''
    document.documentElement.removeAttribute('style')
  })

  it('parte dai default in modo sincrono, prima che lo storage risponda', () => {
    mockGetData.mockReturnValue(new Promise(() => {})) // mai risolta in questo test
    const settings = useSettingsStore()

    expect(settings.state.fontSize).toBe('base')
    expect(settings.state.fontFamily).toBe('system')
    expect(settings.state.reducedMotion).toBe(false)
  })

  it('carica lo stato salvato una volta che lo storage risponde', async () => {
    mockGetData.mockResolvedValue(
      JSON.stringify({ fontSize: 'lg', highContrast: true }),
    )
    const settings = useSettingsStore()

    await vi.waitUntil(() => settings.state.fontSize === 'lg')

    // Merge coi default: i campi non salvati restano quelli di default
    expect(settings.state.fontSize).toBe('lg')
    expect(settings.state.highContrast).toBe(true)
    expect(settings.state.fontFamily).toBe('system')
  })

  it('riporta al default un font salvato non piu\' supportato', async () => {
    mockGetData.mockResolvedValue(JSON.stringify({ fontFamily: 'dyslexic', fontSize: 'lg' }))
    const settings = useSettingsStore()

    await vi.waitUntil(() => settings.state.fontSize === 'lg')

    expect(settings.state.fontFamily).toBe('system')
  })

  it.each(['teal', 'purple', 'slate', 'pink'])('riporta a lavanda l\'accento non piu\' supportato %s', async (accent) => {
    mockGetData.mockResolvedValue(JSON.stringify({ accent, fontSize: 'lg' }))
    const settings = useSettingsStore()

    await vi.waitUntil(() => settings.state.fontSize === 'lg')

    expect(settings.state.accent).toBe('lavender')
  })

  it('usa i default delle notifiche e scarta valori non validi', async () => {
    mockGetData.mockResolvedValue(JSON.stringify({
      fontSize: 'lg',
      notificationLevel: 'everything',
      backgroundCheckSeconds: 5,
      notifyResolved: 'yes',
    }))
    const settings = useSettingsStore()

    await vi.waitUntil(() => settings.state.fontSize === 'lg')

    expect(settings.state.notificationsEnabled).toBe(true)
    expect(settings.state.notificationLevel).toBe('all')
    expect(settings.state.notifyResolved).toBe(false)
    expect(settings.state.backgroundCheckSeconds).toBe(30)
  })

  it('mantiene le preferenze delle notifiche valide', async () => {
    mockGetData.mockResolvedValue(JSON.stringify({
      fontSize: 'lg',
      notificationsEnabled: false,
      notificationLevel: 'critical',
      notifyResolved: true,
      backgroundCheckSeconds: 15,
    }))
    const settings = useSettingsStore()

    await vi.waitUntil(() => settings.state.fontSize === 'lg')

    expect(settings.state).toMatchObject({
      notificationsEnabled: false,
      notificationLevel: 'critical',
      notifyResolved: true,
      backgroundCheckSeconds: 15,
    })
  })

  it.each(['blue', 'orange'])('mantiene l\'accento %s ancora supportato', async (accent) => {
    mockGetData.mockResolvedValue(JSON.stringify({ accent, fontSize: 'lg' }))
    const settings = useSettingsStore()

    await vi.waitUntil(() => settings.state.fontSize === 'lg')

    expect(settings.state.accent).toBe(accent)
  })

  it('torna ai default se la chiave non esiste ancora (prima esecuzione)', async () => {
    // getData rigetta se la chiave non c'è (StorageKeyNotFoundError)
    mockGetData.mockRejectedValue(new Error('NE_ST_NOSTKEY'))
    const settings = useSettingsStore()
    await flushPromises()

    expect(settings.state.fontSize).toBe('base')
  })

  it('set() aggiorna lo stato, applica il DOM e persiste su storage', async () => {
    mockGetData.mockRejectedValue(new Error('NE_ST_NOSTKEY'))
    const settings = useSettingsStore()
    // flushPromises, non solo nextTick: load() è una catena di più
    // microtask (getData rigetta → catch → return → .then() assegna
    // state.value). Un solo nextTick() non garantisce che sia già finita:
    // se il .then() di load() gira DOPO settings.set() qui sotto, ci
    // sovrascrive lo stato appena impostato riportandolo ai default.
    await flushPromises()

    settings.set('fontSize', 'xl')
    await nextTick()

    expect(settings.state.fontSize).toBe('xl')
    expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('20px')
    expect(mockSetData).toHaveBeenCalledWith(
      'nebula_settings',
      expect.stringContaining('"fontSize":"xl"'),
    )
  })

  it('reset() riporta tutti i campi ai default', async () => {
    mockGetData.mockRejectedValue(new Error('NE_ST_NOSTKEY'))
    const settings = useSettingsStore()
    await flushPromises()

    settings.set('fontSize', 'xl')
    settings.set('highContrast', true)
    await nextTick()

    // Verifica intermedia: se set() fosse silenziosamente sovrascritto
    // dalla stessa race di prima, questo fallirebbe qui invece di
    // rendere il test "vero per coincidenza" (i default di reset()
    // sarebbero indistinguibili da un set() mai applicato).
    expect(settings.state.fontSize).toBe('xl')

    settings.reset()
    await nextTick()

    expect(settings.state.fontSize).toBe('base')
    expect(settings.state.highContrast).toBe(false)
  })

  it('applyToDOM imposta le CSS variable e le classi corrette', () => {
    applyToDOM({
      accent: 'violet',
      fontSize: 'sm',
      fontFamily: 'mono',
      lineHeight: 'loose',
      reducedMotion: true,
      highContrast: true,
    })

    const root = document.documentElement
    expect(root.style.getPropertyValue('--app-font-size')).toBe('15px')
    expect(root.style.getPropertyValue('--app-line-height')).toBe('2')
    expect(root.classList.contains('reduce-motion')).toBe(true)
    expect(root.classList.contains('high-contrast')).toBe(true)
    expect(root.dataset.accent).toBe('violet')
  })

  it('applyToDOM rimuove data-accent per la lavanda di default', () => {
    document.documentElement.dataset.accent = 'orange'
    applyToDOM({
      accent: 'lavender',
      fontSize: 'base',
      fontFamily: 'system',
      lineHeight: 'normal',
      reducedMotion: false,
      highContrast: false,
    })
    expect(document.documentElement.dataset.accent).toBeUndefined()
  })
})