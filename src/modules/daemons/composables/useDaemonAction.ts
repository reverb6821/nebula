import { runCmd, runProgram } from '@/composables/useNativeCmd'
import { isWindows } from '@/lib/platform'
import type { Daemon, DaemonStatus, DaemonEnabled } from '@/types/daemon'

// ─── Validazione nomi servizio ────────────────────────────────────────────────
// Le azioni girano con privilegi (pkexec / servizi Windows): il nome passa
// sempre come argomento separato tramite runProgram, mai dentro una stringa
// shell. In piu' viene validato, cosi' un nome non puo' essere letto come
// opzione (`--help`) ne' chiudere la stringa PowerShell (`'`).

export class InvalidServiceNameError extends Error {
  constructor(name: string) {
    super(`Invalid service name: ${JSON.stringify(name)}`)
    this.name = 'InvalidServiceNameError'
  }
}

// Nomi unit systemd (senza `.service`): caratteri ammessi da systemd
// (unit_name_is_valid), incluse le sequenze `\x2d` dei nomi escapati.
const LINUX_SERVICE_RE = /^[A-Za-z0-9][A-Za-z0-9:_.@\\-]*$/
// Nomi servizio Windows: niente virgolette (ne' ' ne' le varianti tipografiche
// che PowerShell tratta come apici), niente / e \.
const WINDOWS_SERVICE_RE = /^[A-Za-z0-9][A-Za-z0-9 _.$#@{}~+-]*$/
// UNIT_NAME_MAX di systemd e lunghezza massima di un nome servizio Windows.
const MAX_SERVICE_NAME_LENGTH = 256

function isValidServiceName(name: string): boolean {
  if (name.length > MAX_SERVICE_NAME_LENGTH) return false
  return (isWindows() ? WINDOWS_SERVICE_RE : LINUX_SERVICE_RE).test(name)
}

function assertServiceName(name: string): string {
  if (!isValidServiceName(name)) throw new InvalidServiceNameError(name)
  return name
}

// ─── Linux parsers ────────────────────────────────────────────────────────────

function mapLinuxStatus(active: string, sub: string): DaemonStatus {
  if (active === 'active' && sub === 'running') return 'active'
  if (active === 'failed') return 'failed'
  if (active === 'inactive') return 'inactive'
  return 'unknown'
}

// ─── Windows parsers ──────────────────────────────────────────────────────────

interface WindowsService {
  Name: string
  DisplayName: string
  Status: number    // 4 = Running, 1 = Stopped
  StartType: number // 2 = Automatic, 3 = Manual, 4 = Disabled
}

function mapWindowsEnabled(startType: number): DaemonEnabled {
  if (startType === 2) return 'enabled'
  if (startType === 4) return 'disabled'
  return 'static' // Manual
}

function mapWindowsStatus(status: number): DaemonStatus {
  if (status === 4) return 'active'
  if (status === 1) return 'inactive'
  return 'unknown'
}

function parseWindowsServices(raw: string): Daemon[] {
  try {
    const services = JSON.parse(raw) as WindowsService[]
    return services.map((s) => ({
      name: s.Name,
      description: s.DisplayName,
      status: mapWindowsStatus(s.Status),
      enabled: mapWindowsEnabled(s.StartType),
    }))
  } catch {
    return []
  }
}

// ─── List ─────────────────────────────────────────────────────────────────────

export async function listDaemons(): Promise<Daemon[]> {
  if (isWindows()) {
    const { stdout } = await runCmd(
      `powershell -NoProfile -Command "Get-Service | Select-Object Name,DisplayName,Status,StartType | ConvertTo-Json -Compress"`,
    )
    return parseWindowsServices(stdout)
  }

  // list-unit-files mostra TUTTE le unit installate, anche quelle mai caricate
  const { stdout: filesOut } = await runCmd(
    'systemctl list-unit-files --type=service --output=json --no-pager',
  )

  // list-units per avere lo stato runtime (active/inactive/failed)
  const { stdout: unitsOut } = await runCmd(
    'systemctl list-units --type=service --all --output=json --no-pager',
  )

  // Mappa dello stato runtime indicizzata per nome
  const runtimeMap = new Map<string, { status: DaemonStatus }>()
  try {
    const units = JSON.parse(unitsOut) as Array<{
      unit: string
      active: string
      sub: string
    }>
    for (const u of units) {
      runtimeMap.set(u.unit, { status: mapLinuxStatus(u.active, u.sub) })
    }
  } catch { /* ignora errori di parsing */ }

  // Costruisci la lista completa da unit-files
  let daemons: Daemon[] = []
  try {
    const files = JSON.parse(filesOut) as Array<{
      unit_file: string
      state: string      // enabled, disabled, static, masked...
      preset: string
    }>

    daemons = files.map((f) => {
      const name = f.unit_file.replace('.service', '')
      const runtime = runtimeMap.get(f.unit_file)
      const enabled: DaemonEnabled =
        f.state === 'enabled' ? 'enabled'
        : f.state === 'disabled' ? 'disabled'
        : f.state === 'static' ? 'static'
        : 'unknown'

      return {
        name,
        description: '',          // non disponibile da unit-files
        status: runtime?.status ?? 'inactive',
        enabled,
      }
    })
  } catch {
    return []
  }

  // Arricchisci con le description tramite systemctl show (batch)
  // Limitato a 100 per non appesantire troppo
  // Nomi non validi esclusi: restano in lista, solo senza descrizione.
  const units = daemons
    .slice(0, 100)
    .filter((d) => isValidServiceName(d.name))
    .map((d) => `${d.name}.service`)
  if (units.length > 0) {
    try {
      const { stdout: showOut } = await runProgram('systemctl', [
        'show', '--property=Id,Description', '--no-pager', '--', ...units,
      ])
      const blocks = showOut.trim().split(/\n\n+/)
      const descMap = new Map<string, string>()
      for (const block of blocks) {
        const id = block.match(/^Id=(.+)$/m)?.[1]?.replace('.service', '')
        const desc = block.match(/^Description=(.+)$/m)?.[1]
        if (id && desc) descMap.set(id, desc)
      }
      daemons = daemons.map((d) => ({
        ...d,
        description: descMap.get(d.name) ?? d.name,
      }))
    } catch { /* descrizioni opzionali */ }
  }

  return daemons
}
// ─── Privileged exec ──────────────────────────────────────────────────────────
// pkexec/powershell possono fallire (prompt polkit annullato, permessi
// negati, nessun polkit agent attivo...) senza che questo sia mai stato
// controllato: runCmd tornava comunque una Promise risolta e lo store
// segnava l'azione come riuscita anche a comando fallito. Risultato: "stop"
// che in UI sembra funzionare ma il demone resta attivo.
async function runPrivileged(program: string, args: string[]): Promise<void> {
  const { exitCode, stderr } = await runProgram(program, args)
  if (exitCode !== 0) {
    throw new Error(stderr.trim() || `Comando fallito (exit code ${exitCode})`)
  }
}

type SystemctlAction = 'start' | 'stop' | 'restart' | 'enable' | 'disable'

function systemctl(action: SystemctlAction, name: string): Promise<void> {
  // `--` chiude le opzioni di systemctl: il nome e' sempre un argomento.
  return runPrivileged('pkexec', ['systemctl', action, '--', `${assertServiceName(name)}.service`])
}

// Il nome e' gia' validato (niente apici): dentro '...' PowerShell lo
// tratta come testo letterale, `$` compreso.
function powershell(script: (quotedName: string) => string, name: string): Promise<void> {
  const quoted = `'${assertServiceName(name)}'`
  return runPrivileged('powershell', ['-NoProfile', '-NonInteractive', '-Command', script(quoted)])
}

// ─── Start / Stop ─────────────────────────────────────────────────────────────

export async function startDaemon(name: string): Promise<void> {
  if (isWindows()) return powershell((n) => `Start-Service -Name ${n}`, name)
  return systemctl('start', name)
}

export async function stopDaemon(name: string): Promise<void> {
  if (isWindows()) return powershell((n) => `Stop-Service -Name ${n} -Force`, name)
  return systemctl('stop', name)
}

export async function restartDaemon(name: string): Promise<void> {
  if (isWindows()) return powershell((n) => `Restart-Service -Name ${n} -Force`, name)
  return systemctl('restart', name)
}

// ─── Enable / Disable (boot autostart) ───────────────────────────────────────

export async function enableDaemon(name: string): Promise<void> {
  if (isWindows()) return powershell((n) => `Set-Service -Name ${n} -StartupType Automatic`, name)
  return systemctl('enable', name)
}

export async function disableDaemon(name: string): Promise<void> {
  if (isWindows()) return powershell((n) => `Set-Service -Name ${n} -StartupType Disabled`, name)
  return systemctl('disable', name)
}
