import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFilesystems, type MountUsage } from '@/composables/useNativeCmd'
import { listFilesystems } from '../../composables/useFileSystemApi'

vi.mock('@/composables/useNativeCmd', () => ({
  readFilesystems: vi.fn<typeof import('@/composables/useNativeCmd')['readFilesystems']>(),
}))

const mockedRead = vi.mocked(readFilesystems)

let nextDev = 1
function mount(source: string, target: string, fsType: string, total: number, avail: number, used: number, dev = nextDev++): MountUsage {
  return { source, target, fsType, totalBytes: total, availBytes: avail, usedBytes: used, dev }
}

describe('listFilesystems', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    nextDev = 1
  })

  it('maps usable filesystems and excludes virtual and empty mounts', async () => {
    mockedRead.mockResolvedValue([
      mount('/dev/sda1', '/', 'ext4', 100000, 25000, 75000),
      mount('tmpfs', '/run', 'tmpfs', 1000, 990, 10),
      mount('proc', '/proc', 'proc', 0, 0, 0),
      mount('none', '/sys/fs/x', 'fusectl', 0, 0, 0),
      mount('/dev/nvme0n1p1', '/home', 'ext4', 200000, 100000, 100000),
    ])

    await expect(listFilesystems()).resolves.toEqual([
      {
        device: '/dev/sda1',
        mount: '/',
        fsType: 'ext4',
        totalBytes: 100000,
        availBytes: 25000,
        usedBytes: 75000,
        usedPercent: 75,
      },
      {
        device: '/dev/nvme0n1p1',
        mount: '/home',
        fsType: 'ext4',
        totalBytes: 200000,
        availBytes: 100000,
        usedBytes: 100000,
        usedPercent: 50,
      },
    ])
  })

  it('excludes running AppImages and read-only images, always 100% full', async () => {
    mockedRead.mockResolvedValue([
      mount('/dev/sda1', '/', 'ext4', 100000, 25000, 75000),
      mount('nebula-dock', '/tmp/.mount_nebulapLABgI', 'fuse.nebula-dock', 120000000, 0, 120000000),
      mount('Foo.AppImage', '/home/u/mnt', 'fuse.Foo.AppImage', 5000, 0, 5000),
      mount('/dev/sr0', '/run/media/u/DVD', 'iso9660', 700000, 0, 700000),
    ])

    const mounts = (await listFilesystems()).map((fs) => fs.mount)
    expect(mounts).toEqual(['/'])
  })

  it('shows a bind-mounted filesystem once, at its shortest mount point', async () => {
    mockedRead.mockResolvedValue([
      mount('/dev/sda2', '/var/lib/containers/x', 'btrfs', 1000, 500, 500, 42),
      mount('/dev/sda2', '/data', 'btrfs', 1000, 500, 500, 42),
      // Subvolume btrfs: stessa sorgente, st_dev diverso, come in df.
      mount('/dev/sda2', '/home', 'btrfs', 1000, 500, 500, 43),
    ])

    const mounts = (await listFilesystems()).map((fs) => fs.mount)
    expect(mounts).toEqual(['/data', '/home'])
  })

  it('throws when the mounts cannot be read and returns no entries when empty', async () => {
    mockedRead.mockRejectedValueOnce(new Error('denied'))
    await expect(listFilesystems()).rejects.toThrow('Unable to read file systems')

    mockedRead.mockResolvedValueOnce([])
    await expect(listFilesystems()).resolves.toEqual([])
  })
})
