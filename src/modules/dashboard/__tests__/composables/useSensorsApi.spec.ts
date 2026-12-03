import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  readSystemStats,
  runProgram,
  spawnStream,
  type CmdResult,
  type StreamHandlers,
  type SystemStatsRaw,
} from '@/composables/useNativeCmd'
import { createSensorsSampler } from '../../composables/useSensorsApi'

vi.mock('@/composables/useNativeCmd', () => ({
  readSystemStats: vi.fn<typeof import('@/composables/useNativeCmd')['readSystemStats']>(),
  runProgram: vi.fn<typeof import('@/composables/useNativeCmd')['runProgram']>(),
  spawnStream: vi.fn<typeof import('@/composables/useNativeCmd')['spawnStream']>(),
}))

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

// sensors -j e nvidia-smi one-shot, in base al programma richiesto.
function programs(sensors: string, nvidia: string | Error) {
  mockedRunProgram.mockImplementation(async (program) => {
    if (program === 'sensors') return ok(sensors)
    if (nvidia instanceof Error) throw nvidia
    return ok(nvidia)
  })
}

const NULLS = { cpuTempC: null, gpuTempC: null, cpuPowerW: null, gpuPowerW: null }

describe('createSensorsSampler', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000)
    mockedReadStats.mockResolvedValue(stats())
  })

  it('prefers package CPU temperature and NVIDIA GPU readings', async () => {
    programs(
      JSON.stringify({
        coretemp: {
          'Package id 0': { temp1_input: 58 },
          Core0: { temp2_input: 62 },
        },
        amdgpu: { edge: { temp1_input: 48 } },
      }),
      '67, 42.5',
    )

    await expect(createSensorsSampler().sample()).resolves.toEqual({
      cpuTempC: 58,
      gpuTempC: 67,
      cpuPowerW: null,
      gpuPowerW: 42.5,
    })
    expect(mockedRunProgram).toHaveBeenCalledWith('sensors', ['-j'])
  })

  it('calculates RAPL power from consecutive energy readings', async () => {
    programs('{}', '')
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
    programs('{invalid', 'bad, N/A')

    const { sample } = createSensorsSampler()
    await expect(sample()).resolves.toEqual(NULLS)
    await expect(sample()).resolves.toEqual(NULLS)
  })

  it('stops launching programs that are not installed', async () => {
    mockedRunProgram.mockRejectedValue(new Error('failed to run command'))

    const { sample } = createSensorsSampler()
    await expect(sample()).resolves.toEqual(NULLS)
    await sample()
    expect(mockedRunProgram).toHaveBeenCalledTimes(2) // sensors + nvidia-smi, una volta sola
  })

  it('reads the GPU from the nvidia-smi stream instead of one-shot calls', async () => {
    programs('{}', '10, 1')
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
