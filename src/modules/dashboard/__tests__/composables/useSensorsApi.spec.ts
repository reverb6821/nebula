import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  readHwmonTemps,
  readSystemStats,
  runProgram,
  spawnStream,
  type CmdResult,
  type HwmonChip,
  type StreamHandlers,
  type SystemStatsRaw,
} from '@/composables/useNativeCmd'
import { createSensorsSampler } from '../../composables/useSensorsApi'

vi.mock('@/composables/useNativeCmd', () => ({
  readHwmonTemps: vi.fn<typeof import('@/composables/useNativeCmd')['readHwmonTemps']>(),
  readSystemStats: vi.fn<typeof import('@/composables/useNativeCmd')['readSystemStats']>(),
  runProgram: vi.fn<typeof import('@/composables/useNativeCmd')['runProgram']>(),
  spawnStream: vi.fn<typeof import('@/composables/useNativeCmd')['spawnStream']>(),
}))

const mockedReadHwmon = vi.mocked(readHwmonTemps)
const mockedReadStats = vi.mocked(readSystemStats)
const mockedRunProgram = vi.mocked(runProgram)
const mockedSpawnStream = vi.mocked(spawnStream)
let nowSpy: ReturnType<typeof vi.spyOn>

function stats(raplEnergyUj = ''): SystemStatsRaw {
  return { stat: '', meminfo: '', netDev: '', diskstats: '', loadavg: '', uptime: '', raplEnergyUj }
}

function ok(stdout: string): CmdResult {
  return { stdout, stderr: '', exitCode: 0 }
}

// Chip hwmon letti dal backend e nvidia-smi one-shot.
function sources(chips: HwmonChip[], nvidia: string | Error) {
  mockedReadHwmon.mockResolvedValue(chips)
  mockedRunProgram.mockImplementation(async () => {
    if (nvidia instanceof Error) throw nvidia
    return ok(nvidia)
  })
}

function chip(name: string, temps: [string, number][]): HwmonChip {
  return { name, temps: temps.map(([label, celsius]) => ({ label, celsius })) }
}

const NULLS = { cpuTempC: null, gpuTempC: null, cpuPowerW: null, gpuPowerW: null }

describe('createSensorsSampler', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000)
    mockedReadStats.mockResolvedValue(stats())
    mockedReadHwmon.mockResolvedValue([])
  })

  it('prefers package CPU temperature and NVIDIA GPU readings', async () => {
    sources(
      [
        chip('nvme', [['Composite', 40]]),
        chip('coretemp', [['Core 0', 62], ['Package id 0', 58]]),
        chip('amdgpu', [['edge', 48]]),
      ],
      '67, 42.5',
    )

    await expect(createSensorsSampler().sample()).resolves.toEqual({
      cpuTempC: 58,
      gpuTempC: 67,
      cpuPowerW: null,
      gpuPowerW: 42.5,
    })
    expect(mockedRunProgram).not.toHaveBeenCalledWith('sensors', expect.anything())
  })

  it('averages CPU sensors without a package label and uses the hwmon GPU', async () => {
    sources(
      [
        chip('k10temp', []),
        chip('zenpower', [['temp1', 50], ['temp2', 60]]),
        chip('amdgpu', [['edge', 48], ['junction', 55]]),
      ],
      new Error('failed to run command'),
    )

    await expect(createSensorsSampler().sample()).resolves.toEqual({
      cpuTempC: 55,
      gpuTempC: 48,
      cpuPowerW: null,
      gpuPowerW: null,
    })
  })

  it('calculates RAPL power from consecutive energy readings', async () => {
    sources([], '')
    mockedReadStats
      .mockResolvedValueOnce(stats('1000000'))
      .mockResolvedValueOnce(stats('3000000'))

    const { sample } = createSensorsSampler()
    await sample()
    nowSpy.mockReturnValue(2000)
    await expect(sample()).resolves.toMatchObject({ cpuPowerW: 2 })
  })

  it('returns unavailable values for malformed or wrapped sensor readings', async () => {
    mockedReadStats
      .mockResolvedValueOnce(stats('5000000'))
      .mockResolvedValueOnce(stats('1000000'))
    sources([], 'bad, N/A')
    mockedReadHwmon.mockRejectedValue(new Error('not allowed'))

    const { sample } = createSensorsSampler()
    await expect(sample()).resolves.toEqual(NULLS)
    await expect(sample()).resolves.toEqual(NULLS)
  })

  it('stops launching nvidia-smi when it is not installed', async () => {
    mockedRunProgram.mockRejectedValue(new Error('failed to run command'))

    const { sample } = createSensorsSampler()
    await expect(sample()).resolves.toEqual(NULLS)
    await sample()
    expect(mockedRunProgram).toHaveBeenCalledOnce()
  })

  it('reads the GPU from the nvidia-smi stream instead of one-shot calls', async () => {
    sources([], '10, 1')
    let handlers: StreamHandlers = {}
    const stop = vi.fn<() => Promise<void>>().mockResolvedValue()
    mockedSpawnStream.mockImplementation(async (_cmd, h) => {
      handlers = h
      return { id: 1, stop }
    })

    const sampler = createSensorsSampler()
    sampler.startGpuStream()
    await Promise.resolve()
    await Promise.resolve()
    expect(mockedSpawnStream.mock.calls[0]![0]).toContain('nvidia-smi')

    handlers.onStdout?.('60, 30\n61, ')
    handlers.onStdout?.('31.5\n')
    await expect(sampler.sample()).resolves.toMatchObject({ gpuTempC: 61, gpuPowerW: 31.5 })
    expect(mockedRunProgram).not.toHaveBeenCalledWith('nvidia-smi', expect.anything())

    sampler.stopGpuStream()
    expect(stop).toHaveBeenCalled()
  })

  it('does not start the stream again when nvidia-smi is missing', async () => {
    let handlers: StreamHandlers = {}
    mockedSpawnStream.mockImplementation(async (_cmd, h) => {
      handlers = h
      return { id: 1, stop: async () => {} }
    })

    const sampler = createSensorsSampler()
    sampler.startGpuStream()
    await Promise.resolve()
    handlers.onExit?.(127)
    sampler.stopGpuStream()
    sampler.startGpuStream()
    expect(mockedSpawnStream).toHaveBeenCalledOnce()
  })
})
