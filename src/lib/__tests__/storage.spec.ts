import { beforeEach, describe, expect, it, vi } from 'vitest'

const tauri = vi.hoisted(() => ({
  isTauri: vi.fn<() => boolean>(),
  get: vi.fn<(key: string) => Promise<unknown>>(),
  set: vi.fn<(key: string, value: unknown) => Promise<void>>(),
}))

vi.mock('@tauri-apps/api/core', () => ({ isTauri: tauri.isTauri }))
vi.mock('@tauri-apps/plugin-store', () => ({
  LazyStore: class {
    get = tauri.get
    set = tauri.set
  },
}))

import { storage, StorageKeyNotFoundError } from '@/lib/storage'

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('storage outside Tauri', () => {
  beforeEach(() => {
    tauri.isTauri.mockReturnValue(false)
  })

  it('rejects for a missing key', async () => {
    await expect(storage.getData('missing')).rejects.toBeInstanceOf(StorageKeyNotFoundError)
  })

  it('round-trips values through localStorage', async () => {
    await storage.setData('k', 'v')
    expect(localStorage.getItem('k')).toBe('v')
    await expect(storage.getData('k')).resolves.toBe('v')
    expect(tauri.set).not.toHaveBeenCalled()
  })
})

describe('storage in Tauri', () => {
  beforeEach(() => {
    tauri.isTauri.mockReturnValue(true)
  })

  it('reads and writes through plugin-store', async () => {
    tauri.get.mockResolvedValue('grid')
    await expect(storage.getData('docker_view_mode')).resolves.toBe('grid')
    await storage.setData('docker_view_mode', 'list')
    expect(tauri.set).toHaveBeenCalledWith('docker_view_mode', 'list')
    expect(localStorage.length).toBe(0)
  })

  it('rejects for a missing key', async () => {
    tauri.get.mockResolvedValue(undefined)
    await expect(storage.getData('nebula_settings')).rejects.toBeInstanceOf(StorageKeyNotFoundError)
  })
})
