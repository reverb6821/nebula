import { beforeEach, describe, expect, it } from 'vitest'
import { ref } from 'vue'
import {
  downsample,
  recordCpuSample,
  resetCpuSamples,
  useCpuHistoryRange,
  type CpuRange,
} from '../../composables/useCpuHistoryRange'

beforeEach(() => resetCpuSamples())

describe('downsample', () => {
  it('returns the last minute unchanged at one point per second', () => {
    const values = Array.from({ length: 90 }, (_, i) => i)
    expect(downsample(values, 60)).toEqual(values.slice(-60))
  })

  it('averages blocks of 5 seconds for 5 minutes, newest block last', () => {
    const values = Array.from({ length: 300 }, (_, i) => i)
    const out = downsample(values, 300)
    expect(out).toHaveLength(60)
    expect(out[0]).toBe(2) // media di 0..4
    expect(out.at(-1)).toBe(297) // media di 295..299
  })

  it('keeps partial history: fewer samples give fewer points', () => {
    // blocchi da 5 dalla fine: [30..70] -> 50, [10, 20] -> 15
    expect(downsample([10, 20, 30, 40, 50, 60, 70], 300)).toEqual([15, 50])
  })
})

describe('useCpuHistoryRange', () => {
  it('switches range on the same samples and ignores invalid values', () => {
    for (let i = 0; i < 120; i++) recordCpuSample(i)
    recordCpuSample(Number.NaN)
    const range = ref<CpuRange>('1m')
    const { values } = useCpuHistoryRange(range)

    expect(values.value).toHaveLength(60)
    expect(values.value.at(-1)).toBe(119)

    range.value = '5m'
    expect(values.value).toHaveLength(24) // 120 campioni / blocchi da 5
    expect(values.value.at(-1)).toBe(117) // media di 115..119
  })

  it('keeps at most 15 minutes of samples', () => {
    for (let i = 0; i < 1000; i++) recordCpuSample(i)
    const { values } = useCpuHistoryRange(ref<CpuRange>('15m'))
    expect(values.value).toHaveLength(60)
    expect(values.value[0]).toBe(107) // primo blocco: 100..114
  })
})
