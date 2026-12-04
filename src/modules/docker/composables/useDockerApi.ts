import { runCmd, runProgram, spawnProgramStream, type CmdStream } from '@/composables/useNativeCmd'
import { isWindows } from '@/lib/platform'
import type {
  DockerImage,
  DockerContainer,
  ContainerStats,
  ContainerStatus,
  PullProgress,
} from '@/types/docker'

// ─── Date parser ─────────────────────────────────────────────────────────────
// Docker CLI restituisce date in formati non standard che rompono new Date():
//   '2024-01-15 10:23:45 +0000 UTC'          (docker images)
//   '2024-01-15 10:23:45 +0000 UTC m=+123.4' (monotonic clock suffix)
//   '2024-01-15 10:23:45 +0100 CET'          (named timezone)
//   '2025-07-16T10:23:45.123456789Z'          (ISO 8601, ok)
// Restituisce unix timestamp in secondi, 0 se non parsabile.

function parseDockerDate(s: string): number {
  if (!s) return 0
  // 1. rimuove il suffisso monotonic clock 'm=+123.456'
  const clean = s.replace(/\s+m=[+-][\d.]+/, '').trim()
  // 2. normalizza il formato spazio-separato in ISO 8601:
  //    '2024-01-15 10:23:45 +0100 CET' -> '2024-01-15T10:23:45+0100'
  //    '2024-01-15 10:23:45 +0000 UTC' -> '2024-01-15T10:23:45Z'
  const normalized = clean
    .replace(
      /^(\d{4}-\d{2}-\d{2})\s(\d{2}:\d{2}:\d{2})\s([+-]\d{4})\s\w+$/,
      '$1T$2$3',
    )
    .replace(
      /^(\d{4}-\d{2}-\d{2})\s(\d{2}:\d{2}:\d{2})\sUTC$/,
      '$1T$2Z',
    )
  const ms = new Date(normalized).getTime()
  return isNaN(ms) ? 0 : Math.floor(ms / 1000)
}

// ─── Validazione argomenti ────────────────────────────────────────────────────
// I comandi con dati variabili passano da runProgram (niente shell), quindi
// `;`, `|`, `$(...)` non possono eseguire altro. La validazione impedisce in
// piu' che un valore che inizia con `-` venga letto da docker come opzione
// (es. `--help`, `-f`) e rifiuta caratteri che docker non accetterebbe.

export class InvalidDockerArgumentError extends Error {
  constructor(kind: string, value: string) {
    super(`Invalid ${kind}: ${JSON.stringify(value)}`)
    this.name = 'InvalidDockerArgumentError'
  }
}

// ID (hex o `sha256:<hex>`) o riferimento immagine:
// [registry[:porta]/]repo[:tag][@sha256:digest]
const IMAGE_REF_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/:@]*$/
// ID o nome container (regola dei nomi Docker: [a-zA-Z0-9][a-zA-Z0-9_.-]*)
const CONTAINER_REF_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/
const MAX_REF_LENGTH = 512

function assertImageRef(value: string): string {
  if (value.length > MAX_REF_LENGTH || !IMAGE_REF_RE.test(value)) {
    throw new InvalidDockerArgumentError('image reference', value)
  }
  return value
}

function assertContainerRef(value: string): string {
  if (value.length > MAX_REF_LENGTH || !CONTAINER_REF_RE.test(value)) {
    throw new InvalidDockerArgumentError('container id', value)
  }
  return value
}

function assertTail(value: number): string {
  if (!Number.isInteger(value) || value < 1) {
    throw new InvalidDockerArgumentError('tail', String(value))
  }
  return String(value)
}

// ─── Health ───────────────────────────────────────────────────────────────────

export async function pingDocker(): Promise<boolean> {
  try {
    if (!isWindows()) {
      // `docker info` parla col socket di Docker. Su systemd, docker.service
      // è quasi sempre abbinato a docker.socket con socket activation: se il
      // servizio è stato fermato ma il socket è ancora attivo, la prima
      // richiesta (anche solo per un ping) lo fa ripartire da sola — quindi
      // aprire questa tab "riaccenderebbe" un demone che l'utente ha fermato
      // apposta. `systemctl is-active` non tocca il socket, solo lo stato
      // dell'unit: è sicuro chiamarlo anche a demone fermo.
      const { stdout, exitCode } = await runCmd('systemctl is-active docker.service')
      if (exitCode !== 0 || stdout.trim() !== 'active') return false
    }
    const { exitCode } = await runCmd('docker info --format "ok"')
    return exitCode === 0
  } catch {
    return false
  }
}

// ─── Size parser ──────────────────────────────────────────────────────────────
// Handles: 128MB, 1.2GB, 512kB, 128MiB, 1.2GiB, 512KiB (docker CLI mixes these)

function parseSize(s: string): number {
  if (!s) return 0
  const n = parseFloat(s)
  const u = s.replace(/[\d.,\s]/g, '').toLowerCase()
  if (u.startsWith('g')) return n * 1024 ** 3
  if (u.startsWith('m')) return n * 1024 ** 2
  if (u.startsWith('k')) return n * 1024
  return n
}

// ─── Images ───────────────────────────────────────────────────────────────────

interface RawImageCli {
  ID: string
  Repository: string
  Tag: string
  Size: string
  CreatedAt: string
}

export async function fetchImages(): Promise<DockerImage[]> {
  const { stdout } = await runCmd('docker images --format "{{json .}}"')

  return stdout
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const raw = JSON.parse(line) as RawImageCli
      const tag = raw.Tag === '<none>' ? '' : `:${raw.Tag}`
      const repo = raw.Repository === '<none>' ? '<none>' : raw.Repository
      return {
        id: raw.ID,
        repoTags: [`${repo}${tag}`],
        size: parseSize(raw.Size),
        created: parseDockerDate(raw.CreatedAt),
      } satisfies DockerImage
    })
}

export async function removeImage(id: string, force = true): Promise<void> {
  const args = force ? ['rmi', '-f', assertImageRef(id)] : ['rmi', assertImageRef(id)]
  const { exitCode, stderr } = await runProgram('docker', args)
  if (exitCode !== 0) throw new Error(stderr.trim() || `Failed to remove image ${id}`)
}

// ─── Pull ─────────────────────────────────────────────────────────────────────

export async function pullImage(
  name: string,
  onProgress: (p: PullProgress) => void,
): Promise<void> {
  try {
    assertImageRef(name)
  } catch (error) {
    const msg = (error as Error).message
    onProgress({ status: msg, done: true, error: msg })
    throw error
  }

  onProgress({ status: `Pulling ${name}…`, done: false })

  const { stdout, stderr, exitCode } = await runProgram('docker', ['pull', name])

  if (exitCode !== 0) {
    const msg = stderr || stdout || 'Pull failed'
    onProgress({ status: msg, done: true, error: msg })
    throw new Error(msg)
  }

  const lines = (stdout + '\n' + stderr).trim().split('\n').filter(Boolean)
  for (const line of lines) {
    onProgress({ status: line, done: false })
  }
  onProgress({ status: 'Pull complete', done: true })
}

// ─── Containers ───────────────────────────────────────────────────────────────

interface RawContainerCli {
  ID: string
  Names: string
  Image: string
  Status: string
  State: string
  Ports: string
  CreatedAt: string
}

function mapStatus(state: string): ContainerStatus {
  const map: Record<string, ContainerStatus> = {
    running: 'running',
    exited: 'exited',
    paused: 'paused',
    restarting: 'restarting',
    dead: 'dead',
    created: 'created',
    removing: 'removing',
  }
  return map[state.toLowerCase()] ?? 'unknown'
}

export async function fetchContainers(): Promise<DockerContainer[]> {
  const { stdout } = await runCmd('docker ps -a --format "{{json .}}"')

  return stdout
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const raw = JSON.parse(line) as RawContainerCli
      return {
        id: raw.ID,
        shortId: raw.ID.slice(0, 12),
        name: raw.Names.replace(/^\//, ''),
        image: raw.Image,
        status: mapStatus(raw.State),
        state: raw.Status,
        ports: raw.Ports ? raw.Ports.split(', ').filter(Boolean) : [],
        created: parseDockerDate(raw.CreatedAt),
      } satisfies DockerContainer
    })
}

export async function startContainer(id: string): Promise<void> {
  const { exitCode, stderr } = await runProgram('docker', ['start', assertContainerRef(id)])
  if (exitCode !== 0) throw new Error(stderr || `Failed to start ${id}`)
}

export async function stopContainer(id: string): Promise<void> {
  const { exitCode, stderr } = await runProgram('docker', ['stop', assertContainerRef(id)])
  if (exitCode !== 0) throw new Error(stderr || `Failed to stop ${id}`)
}

export async function restartContainer(id: string): Promise<void> {
  const { exitCode, stderr } = await runProgram('docker', ['restart', assertContainerRef(id)])
  if (exitCode !== 0) throw new Error(stderr || `Failed to restart ${id}`)
}

export async function removeContainer(id: string, force = true): Promise<void> {
  const args = force ? ['rm', '-f', assertContainerRef(id)] : ['rm', assertContainerRef(id)]
  const { exitCode, stderr } = await runProgram('docker', args)
  if (exitCode !== 0) throw new Error(stderr || `Failed to remove ${id}`)
}

// ─── Logs ─────────────────────────────────────────────────────────────────────
// Un solo processo `docker logs --follow` per il container aperto, invece di
// rilanciare `docker logs --tail` ogni 2s. stdout e stderr arrivano separati
// (docker logs scrive anche su stderr): si uniscono e si riordinano per
// timestamp (format: 2024-01-01T...).

const LOG_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z/

function byTimestamp(a: string, b: string): number {
  const tsA = a.match(LOG_TIMESTAMP_RE)?.[0] ?? ''
  const tsB = b.match(LOG_TIMESTAMP_RE)?.[0] ?? ''
  return tsA.localeCompare(tsB)
}

// Aggiunge le nuove righe, riordina per timestamp e tiene le ultime `limit`.
export function mergeLogLines(current: string[], incoming: string[], limit: number): string[] {
  return [...current, ...incoming].sort(byTimestamp).slice(-limit)
}

export async function followLogs(
  id: string,
  tail: number,
  onLines: (lines: string[]) => void,
): Promise<CmdStream> {
  const args = ['logs', '--follow', '--tail', assertTail(tail), '--timestamps', assertContainerRef(id)]

  // Un buffer per stream: un blocco puo' finire a meta' riga.
  const lineSplitter = () => {
    let buffer = ''
    return (data: string) => {
      const parts = (buffer + data).split('\n')
      buffer = parts.pop() ?? ''
      const lines = parts.filter(Boolean)
      if (lines.length) onLines(lines)
    }
  }

  return spawnProgramStream('docker', args, { onStdout: lineSplitter(), onStderr: lineSplitter() })
}

// ─── Stats ────────────────────────────────────────────────────────────────────

interface RawStatsCli {
  ID: string
  CPUPerc: string  // "0.5%"
  MemUsage: string // "128MiB / 2GiB"
  MemPerc: string  // "6.25%"
  NetIO: string    // "1.2kB / 500B"
}

function parsePerc(s: string): number {
  return parseFloat(s.replace('%', '')) || 0
}

function parseMem(s: string): { usage: number; limit: number } {
  const parts = s.split(' / ')
  return {
    usage: parseSize(parts[0] ?? '0'),
    limit: parseSize(parts[1] ?? '1'),
  }
}

function parseNet(s: string): { rx: number; tx: number } {
  const parts = s.split(' / ')
  return {
    rx: parseSize(parts[0] ?? '0'),
    tx: parseSize(parts[1] ?? '0'),
  }
}

export async function fetchStats(id: string): Promise<ContainerStats> {
  const { stdout, exitCode } = await runProgram('docker', [
    'stats', '--no-stream', '--format', '{{json .}}', assertContainerRef(id),
  ])

  if (exitCode !== 0 || !stdout.trim()) {
    // Container non in running — restituisce stats vuote
    return { id, cpuPercent: 0, memUsage: 0, memLimit: 0, memPercent: 0, netRx: 0, netTx: 0 }
  }

  const raw = JSON.parse(stdout.trim()) as RawStatsCli
  const mem = parseMem(raw.MemUsage)
  const net = parseNet(raw.NetIO)

  return {
    id,
    cpuPercent: parsePerc(raw.CPUPerc),
    memUsage: mem.usage,
    memLimit: mem.limit,
    memPercent: parsePerc(raw.MemPerc),
    netRx: net.rx,
    netTx: net.tx,
  } satisfies ContainerStats
}