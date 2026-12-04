import { beforeEach, describe, expect, it, vi } from 'vitest'

type Message = { event: 'stdout' | 'stderr'; data: string } | { event: 'exit'; data: number }

const core = vi.hoisted(() => {
  class FakeChannel {
    static last: FakeChannel | null = null
    onmessage: (msg: Message) => void = () => {}
    constructor() {
      FakeChannel.last = this
    }
  }
  return {
    FakeChannel,
    isTauri: vi.fn<() => boolean>(),
    invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  }
})

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: core.isTauri,
  invoke: core.invoke,
  Channel: core.FakeChannel,
}))

import { readSystemStats, runCmd, runProgram, spawnProgramStream, spawnStream } from '@/composables/useNativeCmd'

function emit(msg: Message) {
  core.FakeChannel.last!.onmessage(msg)
}

beforeEach(() => {
  vi.clearAllMocks()
  core.FakeChannel.last = null
  core.isTauri.mockReturnValue(true)
  vi.spyOn(console, 'debug').mockImplementation(() => {})
})

describe('runCmd', () => {
  it('returns an empty result outside Tauri without invoking', async () => {
    core.isTauri.mockReturnValue(false)
    await expect(runCmd('ls')).resolves.toEqual({ stdout: '', stderr: '', exitCode: 0 })
    expect(core.invoke).not.toHaveBeenCalled()
  })

  it('invokes run_cmd and returns its result', async () => {
    core.invoke.mockResolvedValue({ stdout: 'a\n', stderr: '', exitCode: 2 })
    await expect(runCmd('false')).resolves.toEqual({ stdout: 'a\n', stderr: '', exitCode: 2 })
    expect(core.invoke).toHaveBeenCalledWith('run_cmd', { cmd: 'false' })
  })
})

describe('runProgram', () => {
  it('returns an empty result outside Tauri without invoking', async () => {
    core.isTauri.mockReturnValue(false)
    await expect(runProgram('docker', ['ps'])).resolves.toEqual({ stdout: '', stderr: '', exitCode: 0 })
    expect(core.invoke).not.toHaveBeenCalled()
  })

  it('invokes run_program with program and separate args', async () => {
    core.invoke.mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 })
    await runProgram('docker', ['pull', 'a; id'])
    expect(core.invoke).toHaveBeenCalledWith('run_program', { program: 'docker', args: ['pull', 'a; id'] })
  })
})

describe('readSystemStats', () => {
  it('returns empty counters outside Tauri without invoking', async () => {
    core.isTauri.mockReturnValue(false)
    await expect(readSystemStats()).resolves.toMatchObject({ stat: '', meminfo: '' })
    expect(core.invoke).not.toHaveBeenCalled()
  })

  it('invokes read_system_stats', async () => {
    core.invoke.mockResolvedValue({ stat: 'cpu 1' })
    await expect(readSystemStats()).resolves.toEqual({ stat: 'cpu 1' })
    expect(core.invoke).toHaveBeenCalledWith('read_system_stats')
  })
})

describe('spawnStream', () => {
  it('returns a no-op stream outside Tauri', async () => {
    core.isTauri.mockReturnValue(false)
    const stream = await spawnStream('top', {})
    expect(stream.id).toBe(-1)
    await stream.stop()
    expect(core.invoke).not.toHaveBeenCalled()
  })

  it('forwards channel events to the handlers', async () => {
    core.invoke.mockResolvedValue(7)
    const onStdout = vi.fn<(data: string) => void>()
    const onStderr = vi.fn<(data: string) => void>()
    const onExit = vi.fn<(code: number) => void>()

    const stream = await spawnStream('loop', { onStdout, onStderr, onExit })

    expect(stream.id).toBe(7)
    expect(core.invoke).toHaveBeenCalledWith('spawn_stream', { cmd: 'loop', onEvent: core.FakeChannel.last })
    emit({ event: 'stdout', data: 'line\n' })
    emit({ event: 'stderr', data: 'warn\n' })
    emit({ event: 'exit', data: 1 })
    emit({ event: 'stdout', data: 'late\n' })

    expect(onStdout).toHaveBeenCalledTimes(1)
    expect(onStdout).toHaveBeenCalledWith('line\n')
    expect(onStderr).toHaveBeenCalledWith('warn\n')
    expect(onExit).toHaveBeenCalledWith(1)
  })

  it('stops the native process once and ignores later events', async () => {
    core.invoke.mockResolvedValue(3)
    const onStdout = vi.fn<(data: string) => void>()
    const stream = await spawnStream('loop', { onStdout })

    await stream.stop()
    await stream.stop()
    emit({ event: 'stdout', data: 'after stop\n' })

    expect(core.invoke).toHaveBeenCalledWith('stop_stream', { id: 3 })
    expect(core.invoke.mock.calls.filter(([cmd]) => cmd === 'stop_stream')).toHaveLength(1)
    expect(onStdout).not.toHaveBeenCalled()
  })

  it('does not throw if the process already exited when stopping', async () => {
    core.invoke.mockResolvedValueOnce(4).mockRejectedValueOnce(new Error('gone'))
    const stream = await spawnStream('loop', {})
    await expect(stream.stop()).resolves.toBeUndefined()
  })
})

describe('spawnProgramStream', () => {
  it('returns a no-op stream outside Tauri', async () => {
    core.isTauri.mockReturnValue(false)
    const stream = await spawnProgramStream('docker', ['logs'], {})
    expect(stream.id).toBe(-1)
    expect(core.invoke).not.toHaveBeenCalled()
  })

  it('invokes spawn_program with separate args and forwards events', async () => {
    core.invoke.mockResolvedValue(9)
    const onStdout = vi.fn<(data: string) => void>()

    const stream = await spawnProgramStream('docker', ['logs', 'a; id'], { onStdout })
    emit({ event: 'stdout', data: 'line\n' })
    await stream.stop()

    expect(core.invoke).toHaveBeenCalledWith('spawn_program', {
      program: 'docker',
      args: ['logs', 'a; id'],
      onEvent: core.FakeChannel.last,
    })
    expect(onStdout).toHaveBeenCalledWith('line\n')
    expect(core.invoke).toHaveBeenCalledWith('stop_stream', { id: 9 })
  })
})
