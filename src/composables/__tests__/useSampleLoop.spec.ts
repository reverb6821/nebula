import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useSampleLoop } from '../useSampleLoop'

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((r) => { resolve = r })
  return { promise, resolve }
}

describe('useSampleLoop', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('ticks immediately and then every interval, minus the tick duration', async () => {
    const tick = vi.fn<() => Promise<void>>(async () => { await new Promise((r) => setTimeout(r, 300)) })
    const { resume, pause } = useSampleLoop(tick, 1000)

    resume()
    expect(tick).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(999)
    expect(tick).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(tick).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(tick).toHaveBeenCalledTimes(3)
    pause()
  })

  it('never overlaps a slow tick and starts the next one right after it', async () => {
    const pending: ReturnType<typeof deferred>[] = []
    const tick = vi.fn<() => Promise<void>>(() => {
      const d = deferred()
      pending.push(d)
      return d.promise
    })
    const { resume, pause } = useSampleLoop(tick, 1000)

    resume()
    await vi.advanceTimersByTimeAsync(2500)
    expect(tick).toHaveBeenCalledTimes(1)

    pending[0]!.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(tick).toHaveBeenCalledTimes(2)
    pause()
  })

  it('keeps running after a failed tick and stops on pause', async () => {
    const tick = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined)
    const { resume, pause } = useSampleLoop(tick, 1000)

    resume()
    await vi.advanceTimersByTimeAsync(1000)
    expect(tick).toHaveBeenCalledTimes(2)

    pause()
    await vi.advanceTimersByTimeAsync(5000)
    expect(tick).toHaveBeenCalledTimes(2)
  })

  it('does not run two loops when resumed while a tick is in flight', async () => {
    const pending: ReturnType<typeof deferred>[] = []
    const tick = vi.fn<() => Promise<void>>(() => {
      const d = deferred()
      pending.push(d)
      return d.promise
    })
    const { resume, pause } = useSampleLoop(tick, 1000)

    resume()
    pause()
    resume()
    expect(tick).toHaveBeenCalledTimes(2)
    pending.forEach((d) => d.resolve())
    await vi.advanceTimersByTimeAsync(1000)
    // Solo il ciclo attivo pianifica il tick successivo.
    expect(tick).toHaveBeenCalledTimes(3)
    pause()
  })

  it('stops when its effect scope is disposed', async () => {
    const tick = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    const scope = effectScope()
    scope.run(() => useSampleLoop(tick, 1000).resume())
    scope.stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(tick).toHaveBeenCalledOnce()
  })
})
