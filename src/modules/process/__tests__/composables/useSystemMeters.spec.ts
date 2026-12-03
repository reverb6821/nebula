import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createSystemMetersSampler } from '../../composables/useSystemMeters'

vi.mock('@/composables/useNativeCmd', () => ({
  readSystemStats: vi.fn<typeof import('@/composables/useNativeCmd')['readSystemStats']>(),
}))

import { readSystemStats, type SystemStatsRaw } from '@/composables/useNativeCmd'

const mockReadStats = vi.mocked(readSystemStats)

// t0: overall total=1000 idle=850 (user100 nice0 system50 idle800 iowait50);
//     cpu0 total=500 idle=425 (metà dei valori overall, stessa proporzione)
const STAT_T0 = [
  'cpu  100 0 50 800 50 0 0 0 0 0',
  'cpu0 50 0 25 400 25 0 0 0 0 0',
].join('\n')

// t1: overall total=2000 idle=1700 (raddoppio esatto rispetto a t0);
//     cpu0 total=1000 idle=850 (raddoppio esatto)
// Delta overall: dTotal=1000 dIdle=850 → (1000-850)/1000 = 15%
// Delta cpu0:    dTotal=500  dIdle=425  → (500-425)/500   = 15%
const STAT_T1 = [
  'cpu  200 0 100 1600 100 0 0 0 0 0',
  'cpu0 100 0 50 800 50 0 0 0 0 0',
].join('\n')

const MEMINFO = [
  'MemTotal:       16000000 kB',
  'MemAvailable:   10000000 kB',
  'SwapTotal:       2000000 kB',
  'SwapFree:        1500000 kB',
].join('\n')

const LOADAVG = '1.50 1.20 0.90 2/300 12345'
const UPTIME = '12345.67 54321.00'

function rawStats(stat: string): SystemStatsRaw {
  return { stat, meminfo: MEMINFO, netDev: '', diskstats: '', loadavg: LOADAVG, uptime: UPTIME, raplEnergyUj: '' }
}

describe('createSystemMetersSampler', () => {
  beforeEach(() => {
    mockReadStats.mockReset()
  })

  it('torna null se /proc/stat non e\' disponibile', async () => {
    mockReadStats.mockResolvedValue(rawStats(''))
    const sample = createSystemMetersSampler()

    expect(await sample()).toBeNull()
  })

  it('al primo campione, senza un precedente con cui calcolare il delta, i core hanno percent 0', async () => {
    mockReadStats.mockResolvedValue(rawStats(STAT_T0))
    const sample = createSystemMetersSampler()

    const result = await sample()
    expect(result?.cores).toEqual([{ id: 0, percent: 0 }])
  })

  it('dal secondo campione in poi calcola il delta CPU corretto (overall e per-core)', async () => {
    const sample = createSystemMetersSampler()

    mockReadStats.mockResolvedValueOnce(rawStats(STAT_T0))
    await sample()

    mockReadStats.mockResolvedValueOnce(rawStats(STAT_T1))
    const result = await sample()

    expect(result?.cores).toEqual([{ id: 0, percent: 15 }])
  })

  it('calcola memoria e swap usati/totali in byte da /proc/meminfo', async () => {
    mockReadStats.mockResolvedValue(rawStats(STAT_T0))
    const sample = createSystemMetersSampler()

    const result = await sample()

    expect(result?.memTotalBytes).toBe(16_000_000 * 1024)
    expect(result?.memUsedBytes).toBe((16_000_000 - 10_000_000) * 1024)
    expect(result?.swapTotalBytes).toBe(2_000_000 * 1024)
    expect(result?.swapUsedBytes).toBe((2_000_000 - 1_500_000) * 1024)
  })

  it('legge loadAvg e uptimeSeconds dai rispettivi file /proc', async () => {
    mockReadStats.mockResolvedValue(rawStats(STAT_T0))
    const sample = createSystemMetersSampler()

    const result = await sample()

    expect(result?.loadAvg).toEqual([1.5, 1.2, 0.9])
    expect(result?.uptimeSeconds).toBeCloseTo(12345.67)
  })

  it('due istanze diverse del sampler non condividono lo stato "prev"', async () => {
    mockReadStats.mockResolvedValue(rawStats(STAT_T0))

    const sampleA = createSystemMetersSampler()
    const sampleB = createSystemMetersSampler()

    await sampleA() // popola il prev di A

    mockReadStats.mockResolvedValueOnce(rawStats(STAT_T1))
    // B non ha ancora un prev proprio: anche ricevendo il campione "t1",
    // per B è il PRIMO campione in assoluto → percent 0, non 15.
    const resultB = await sampleB()

    expect(resultB?.cores).toEqual([{ id: 0, percent: 0 }])
  })
})