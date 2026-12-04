import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { clampDuration, isShiftedByOne, useChartScroll } from '@/composables/useChartScroll'

describe('isShiftedByOne', () => {
  it('riconosce una finestra piena avanzata di un campione', () => {
    expect(isShiftedByOne([1, 2, 3], [2, 3, 4], 3)).toBe(true)
  })

  it('riconosce una finestra che si sta riempiendo', () => {
    expect(isShiftedByOne([1, 2], [1, 2, 3], 5)).toBe(true)
  })

  it('rifiuta dati sostituiti o ricampionati', () => {
    expect(isShiftedByOne([1, 2, 3], [9, 3, 4], 3)).toBe(false)
    expect(isShiftedByOne([1, 2, 3], [1, 2, 3], 3)).toBe(false)
    expect(isShiftedByOne([1, 2, 3, 4], [3, 4], 4)).toBe(false)
    expect(isShiftedByOne([], [1], 3)).toBe(false)
  })
})

describe('clampDuration', () => {
  it('limita la durata tra 200 e 1500 ms, 1000 se non misurabile', () => {
    expect(clampDuration(950)).toBe(950)
    expect(clampDuration(50)).toBe(200)
    expect(clampDuration(10_000)).toBe(1500)
    expect(clampDuration(Number.NaN)).toBe(1000)
  })
})

describe('useChartScroll', () => {
  let frames: FrameRequestCallback[] = []

  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => { frames = [] })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function flushFrames() {
    while (frames.length) frames.shift()!(0)
  }

  function setup(initial: number[]) {
    const values = ref(initial)
    const scope = effectScope()
    const scroll = scope.run(() => useChartScroll(() => [values.value], () => 3, () => 10))!
    return { values, scroll, scope }
  }

  it('su un nuovo campione parte spostato di un passo e scorre a 0', async () => {
    const { values, scroll } = setup([1, 2, 3])

    values.value = [2, 3, 4]
    await nextTick()
    expect(scroll.style.value).toEqual({ transform: 'translateX(10px)', transition: 'none' })
    expect(scroll.leads.value).toEqual([1])

    flushFrames()
    expect(scroll.style.value.transform).toBe('translateX(0px)')
    expect(scroll.style.value.transition).toMatch(/^transform \d+ms linear$/)
  })

  it('applica subito i dati sostituiti, senza scorrimento', async () => {
    const { values, scroll } = setup([1, 2, 3])

    values.value = [7, 8, 9]
    await nextTick()
    expect(scroll.style.value).toEqual({ transform: 'translateX(0px)', transition: 'none' })
    expect(scroll.leads.value).toEqual([null])
  })

  it('non interrompe lo scorrimento se arrivano gli stessi valori in un array nuovo', async () => {
    const { values, scroll } = setup([1, 2, 3])

    values.value = [2, 3, 4]
    await nextTick()
    flushFrames()
    values.value = [2, 3, 4]
    await nextTick()
    expect(scroll.style.value.transform).toBe('translateX(0px)')
    expect(scroll.style.value.transition).toMatch(/^transform \d+ms linear$/)
    expect(scroll.leads.value).toEqual([1])
  })
})
