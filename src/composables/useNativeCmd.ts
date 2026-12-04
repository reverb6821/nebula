import { Channel, invoke, isTauri } from '@tauri-apps/api/core'

// Esecuzione di comandi di sistema tramite il backend Rust
// (src-tauri/src/cmd.rs). Fuori da Tauri (dev in browser, E2E) i comandi
// non vengono eseguiti e restituiscono un risultato vuoto.

export interface CmdResult {
  stdout: string
  stderr: string
  exitCode: number
}

export async function runCmd(cmd: string): Promise<CmdResult> {
  if (!isTauri()) {
    console.debug('[native mock] runCmd:', cmd)
    return { stdout: '', stderr: '', exitCode: 0 }
  }
  return invoke<CmdResult>('run_cmd', { cmd })
}

// Esegue `program` con argomenti separati, senza shell: `;`, `|`, `$(...)`
// e simili negli argomenti restano testo. Usarla ogni volta che un
// argomento viene da dati esterni (nomi, id, input utente) invece di
// interpolarlo nella stringa di runCmd.
export async function runProgram(program: string, args: string[]): Promise<CmdResult> {
  if (!isTauri()) {
    console.debug('[native mock] runProgram:', program, args)
    return { stdout: '', stderr: '', exitCode: 0 }
  }
  return invoke<CmdResult>('run_program', { program, args })
}

// ─── Contatori di sistema ──────────────────────────────────────────────────
// Testo grezzo di /proc/stat, /proc/meminfo, ... letto dal backend senza
// avviare processi (src-tauri/src/stats.rs). Un file assente e' una
// stringa vuota (es. su Windows, o RAPL su CPU non Intel).

export interface SystemStatsRaw {
  stat: string
  meminfo: string
  netDev: string
  diskstats: string
  loadavg: string
  uptime: string
  raplEnergyUj: string
}

const EMPTY_SYSTEM_STATS: SystemStatsRaw = {
  stat: '', meminfo: '', netDev: '', diskstats: '', loadavg: '', uptime: '', raplEnergyUj: '',
}

export async function readSystemStats(): Promise<SystemStatsRaw> {
  if (!isTauri()) {
    console.debug('[native mock] readSystemStats')
    return { ...EMPTY_SYSTEM_STATS }
  }
  return invoke<SystemStatsRaw>('read_system_stats')
}

// Temperature dei chip /sys/class/hwmon (gli stessi dati di `sensors`),
// lette dal backend senza avviare processi. Vuoto dove hwmon non c'e'.
export interface HwmonChip {
  name: string
  temps: { label: string; celsius: number }[]
}

export async function readHwmonTemps(): Promise<HwmonChip[]> {
  if (!isTauri()) {
    console.debug('[native mock] readHwmonTemps')
    return []
  }
  return invoke<HwmonChip[]>('read_hwmon_temps')
}

// Filesystem montati con spazio in byte (/proc/self/mounts + statvfs), al
// posto di `df`. `dev` identifica il filesystem per scartare i bind mount.
export interface MountUsage {
  source: string
  target: string
  fsType: string
  totalBytes: number
  availBytes: number
  usedBytes: number
  dev: number
}

export async function readFilesystems(): Promise<MountUsage[]> {
  if (!isTauri()) {
    console.debug('[native mock] readFilesystems')
    return []
  }
  return invoke<MountUsage[]>('read_filesystems')
}

// ─── Streaming (processo long-running) ─────────────────────────────────────
// Il processo resta vivo e il backend inoltra l'output su un Channel,
// invece di rilanciare un comando da un setInterval lato JS. Utile per
// sostituire un polling con un unico processo nativo persistente.

export interface CmdStream {
  id: number
  stop: () => Promise<void>
}

export interface StreamHandlers {
  onStdout?: (data: string) => void
  onStderr?: (data: string) => void
  onExit?: (code: number) => void
}

type StreamEvent =
  | { event: 'stdout'; data: string }
  | { event: 'stderr'; data: string }
  | { event: 'exit'; data: number }

export async function spawnStream(cmd: string, handlers: StreamHandlers): Promise<CmdStream> {
  if (!isTauri()) {
    console.debug('[native mock] spawnStream:', cmd)
    return { id: -1, stop: async () => {} }
  }
  return startStream(handlers, (onEvent) => invoke<number>('spawn_stream', { cmd, onEvent }))
}

// Come spawnStream, ma senza shell (stesso contratto di runProgram): per
// gli stream con argomenti che vengono da dati, es. `docker logs --follow <id>`.
export async function spawnProgramStream(
  program: string,
  args: string[],
  handlers: StreamHandlers,
): Promise<CmdStream> {
  if (!isTauri()) {
    console.debug('[native mock] spawnProgramStream:', program, args)
    return { id: -1, stop: async () => {} }
  }
  return startStream(handlers, (onEvent) => invoke<number>('spawn_program', { program, args, onEvent }))
}

async function startStream(
  handlers: StreamHandlers,
  spawn: (onEvent: Channel<StreamEvent>) => Promise<number>,
): Promise<CmdStream> {
  // Dopo stop() eventuali messaggi gia' in coda vanno ignorati.
  let stopped = false
  const onEvent = new Channel<StreamEvent>()
  onEvent.onmessage = (msg) => {
    if (stopped) return
    switch (msg.event) {
      case 'stdout':
        handlers.onStdout?.(msg.data)
        break
      case 'stderr':
        handlers.onStderr?.(msg.data)
        break
      case 'exit':
        stopped = true
        handlers.onExit?.(msg.data)
        break
    }
  }

  const id = await spawn(onEvent)

  return {
    id,
    stop: async () => {
      if (stopped) return
      stopped = true
      try {
        await invoke('stop_stream', { id })
      } catch {
        // già terminato: va bene così
      }
    },
  }
}
