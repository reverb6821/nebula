import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runCmd, runProgram } from '@/composables/useNativeCmd'
import {
  InvalidServiceNameError,
  disableDaemon,
  enableDaemon,
  listDaemons,
  restartDaemon,
  startDaemon,
  stopDaemon,
} from '../composables/useDaemonAction'

vi.mock('@/composables/useNativeCmd', () => ({
  runCmd: vi.fn<typeof import('@/composables/useNativeCmd')['runCmd']>(),
  runProgram: vi.fn<typeof import('@/composables/useNativeCmd')['runProgram']>(),
}))

const mockedRunCmd = vi.mocked(runCmd)
const mockedRunProgram = vi.mocked(runProgram)

describe('useDaemonAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    mockedRunCmd.mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 })
    mockedRunProgram.mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 })
  })

  it('maps Linux unit files and runtime state into daemons', async () => {
    mockedRunCmd
      .mockResolvedValueOnce({
        stdout: JSON.stringify([
          { unit_file: 'nginx.service', state: 'enabled', preset: 'enabled' },
          { unit_file: 'cron.service', state: 'static', preset: 'enabled' },
        ]),
        stderr: '',
        exitCode: 0,
      })
      .mockResolvedValueOnce({
        stdout: JSON.stringify([
          { unit: 'nginx.service', active: 'active', sub: 'running' },
          { unit: 'cron.service', active: 'failed', sub: 'failed' },
        ]),
        stderr: '',
        exitCode: 0,
      })
    mockedRunProgram.mockResolvedValueOnce({
      stdout: 'Id=nginx.service\nDescription=NGINX Web Server\n\nId=cron.service\nDescription=Job Scheduler',
      stderr: '',
      exitCode: 0,
    })

    await expect(listDaemons()).resolves.toEqual([
      {
        name: 'nginx',
        description: 'NGINX Web Server',
        status: 'active',
        enabled: 'enabled',
      },
      {
        name: 'cron',
        description: 'Job Scheduler',
        status: 'failed',
        enabled: 'static',
      },
    ])
  })

  it('maps Windows service status and startup type', async () => {
    vi.stubEnv('TAURI_ENV_PLATFORM', 'windows')
    mockedRunCmd.mockResolvedValue({
      stdout: JSON.stringify([
        { Name: 'Spooler', DisplayName: 'Print Spooler', Status: 4, StartType: 2 },
        { Name: 'ManualSvc', DisplayName: 'Manual Service', Status: 1, StartType: 3 },
        { Name: 'DisabledSvc', DisplayName: 'Disabled Service', Status: 9, StartType: 4 },
      ]),
      stderr: '',
      exitCode: 0,
    })

    await expect(listDaemons()).resolves.toEqual([
      { name: 'Spooler', description: 'Print Spooler', status: 'active', enabled: 'enabled' },
      { name: 'ManualSvc', description: 'Manual Service', status: 'inactive', enabled: 'static' },
      { name: 'DisabledSvc', description: 'Disabled Service', status: 'unknown', enabled: 'disabled' },
    ])
  })

  it('returns an empty list when Linux unit-file JSON is invalid', async () => {
    mockedRunCmd
      .mockResolvedValueOnce({ stdout: '{invalid', stderr: '', exitCode: 0 })
      .mockResolvedValueOnce({ stdout: '', stderr: '', exitCode: 0 })

    await expect(listDaemons()).resolves.toEqual([])
  })

  it('uses pkexec systemctl for Linux daemon actions', async () => {
    await startDaemon('nginx')
    await stopDaemon('nginx')
    await restartDaemon('nginx')
    await enableDaemon('nginx')
    await disableDaemon('nginx')

    for (const [i, action] of ['start', 'stop', 'restart', 'enable', 'disable'].entries()) {
      expect(mockedRunProgram).toHaveBeenNthCalledWith(i + 1, 'pkexec', ['systemctl', action, '--', 'nginx.service'])
    }
    expect(mockedRunCmd).not.toHaveBeenCalled()
  })

  it('throws the command stderr when a privileged action fails', async () => {
    mockedRunProgram.mockResolvedValue({ stdout: '', stderr: 'permission denied', exitCode: 1 })

    await expect(startDaemon('nginx')).rejects.toThrow('permission denied')
  })

  it('passes the systemctl show units as separate arguments', async () => {
    mockedRunCmd
      .mockResolvedValueOnce({
        stdout: JSON.stringify([
          { unit_file: 'nginx.service', state: 'enabled', preset: 'enabled' },
          { unit_file: 'evil;id.service', state: 'enabled', preset: 'enabled' },
        ]),
        stderr: '',
        exitCode: 0,
      })
      .mockResolvedValueOnce({ stdout: '[]', stderr: '', exitCode: 0 })

    const daemons = await listDaemons()

    expect(mockedRunProgram).toHaveBeenCalledWith('systemctl', [
      'show', '--property=Id,Description', '--no-pager', '--', 'nginx.service',
    ])
    // Il nome non valido resta in lista, ma senza descrizione da systemctl.
    expect(daemons.map((d) => d.name)).toEqual(['nginx', 'evil;id'])
  })

  it('accepts systemd template and escaped unit names', async () => {
    await startDaemon('getty@tty1')
    await startDaemon('systemd-fsck@dev-disk-by\\x2duuid-1234')
    expect(mockedRunProgram).toHaveBeenNthCalledWith(1, 'pkexec', ['systemctl', 'start', '--', 'getty@tty1.service'])
    expect(mockedRunProgram).toHaveBeenNthCalledWith(2, 'pkexec', [
      'systemctl', 'start', '--', 'systemd-fsck@dev-disk-by\\x2duuid-1234.service',
    ])
  })

  it.each([
    'nginx; rm -rf /',
    'nginx && id',
    '$(id)',
    '`id`',
    'nginx\nid',
    'nginx id',
    '--help',
    '-f',
    '',
    'a'.repeat(257),
  ])('rejects the Linux service name %j without running anything', async (name) => {
    for (const action of [startDaemon, stopDaemon, restartDaemon, enableDaemon, disableDaemon]) {
      await expect(action(name)).rejects.toBeInstanceOf(InvalidServiceNameError)
    }
    expect(mockedRunProgram).not.toHaveBeenCalled()
    expect(mockedRunCmd).not.toHaveBeenCalled()
  })

  describe('on Windows', () => {
    beforeEach(() => {
      vi.stubEnv('TAURI_ENV_PLATFORM', 'windows')
    })

    it('runs PowerShell without a shell, with the name single-quoted', async () => {
      await startDaemon('Spooler')
      await stopDaemon('Spooler')
      await restartDaemon('Spooler')
      await enableDaemon('Spooler')
      await disableDaemon('Spooler')

      const scripts = mockedRunProgram.mock.calls.map(([program, args]) => {
        expect(program).toBe('powershell')
        expect(args.slice(0, 3)).toEqual(['-NoProfile', '-NonInteractive', '-Command'])
        return args[3]
      })
      expect(scripts).toEqual([
        "Start-Service -Name 'Spooler'",
        "Stop-Service -Name 'Spooler' -Force",
        "Restart-Service -Name 'Spooler' -Force",
        "Set-Service -Name 'Spooler' -StartupType Automatic",
        "Set-Service -Name 'Spooler' -StartupType Disabled",
      ])
    })

    it.each([
      "Spooler'; Stop-Computer; '",
      'Spooler\u2019; Stop-Computer',
      'Spooler"',
      'a/b',
      'a\\b',
      '',
    ])('rejects the Windows service name %j without running anything', async (name) => {
      await expect(startDaemon(name)).rejects.toBeInstanceOf(InvalidServiceNameError)
      expect(mockedRunProgram).not.toHaveBeenCalled()
    })
  })
})
