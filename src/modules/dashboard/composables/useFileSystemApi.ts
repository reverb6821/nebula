import { readFilesystems, type MountUsage } from '@/composables/useNativeCmd'
import type { FsEntry } from '@/types/resources'

// Filesystem "non reali" da escludere dalla tabella (tmpfs, mount di
// sistema, squashfs dei pacchetti snap, ecc.) — stessa logica di `df -h`
// quando usato interattivamente da un umano che vuole vedere solo i dischi.
const FS_BLOCKLIST = new Set([
  'tmpfs', 'devtmpfs', 'proc', 'sysfs', 'cgroup', 'cgroup2', 'pstore', 'bpf',
  'tracefs', 'debugfs', 'mqueue', 'hugetlbfs', 'devpts', 'securityfs', 'autofs',
  'binfmt_misc', 'configfs', 'fusectl', 'overlay', 'squashfs', 'efivarfs', 'ramfs',
  // Immagini in sola lettura (ISO, erofs...): sempre "piene", non sono spazio utente.
  'iso9660', 'udf', 'erofs', 'cramfs',
])

// AppImage in esecuzione (compresa Nebula stessa): l'immagine e' montata
// via FUSE in /tmp/.mount_<nome>, in sola lettura e piena al 100%. Senza
// questo filtro faceva scattare l'avviso "filesystem al 90%".
function isAppImageMount(target: string, fsType: string): boolean {
  return target.startsWith('/tmp/.mount_') || /^fuse\..*appimage/i.test(fsType)
}

// Lo stesso filesystem montato piu' volte (bind mount, mount impilati)
// compare una sola volta, con il punto di montaggio piu' corto: la stessa
// scelta di `df`.
function dedupeByDevice(mounts: MountUsage[]): MountUsage[] {
  const byDev = new Map<string, MountUsage>()
  for (const m of mounts) {
    const key = m.dev === 0 ? `${m.source}\0${m.target}` : String(m.dev)
    const seen = byDev.get(key)
    if (!seen || m.target.length < seen.target.length) byDev.set(key, m)
  }
  return [...byDev.values()]
}

export async function listFilesystems(): Promise<FsEntry[]> {
  let mounts: MountUsage[]
  try {
    mounts = await readFilesystems()
  } catch {
    throw new Error('Unable to read file systems')
  }

  return dedupeByDevice(mounts)
    .filter((m) => m.source && !FS_BLOCKLIST.has(m.fsType) && !isAppImageMount(m.target, m.fsType))
    .filter((m) => m.totalBytes > 0)
    .map((m): FsEntry => ({
      device: m.source,
      mount: m.target,
      fsType: m.fsType,
      totalBytes: m.totalBytes,
      availBytes: m.availBytes,
      usedBytes: m.usedBytes,
      usedPercent: (m.usedBytes / m.totalBytes) * 100,
    }))
}
