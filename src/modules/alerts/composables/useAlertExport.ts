import { isTauri } from '@tauri-apps/api/core'
import { documentDir, join } from '@tauri-apps/api/path'
import { mkdir, writeTextFile } from '@tauri-apps/plugin-fs'
import type { AlertEvent, SourceHealth } from '@/types/alert'
import { serializeAlertLog } from '@/modules/alerts/utils/serializeAlertLog'

// Cartella di export: deve restare allineata allo scope fs in
// src-tauri/capabilities/default.json ($DOCUMENT/nebula-alerts).
const EXPORT_DIRECTORY_NAME = 'nebula-alerts'

function createExportSessionId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return `alert-export-${Date.now()}`
}

export async function exportAlertLog(events: AlertEvent[], sourceHealth: SourceHealth[]): Promise<void> {
  if (!isTauri()) return

  const exportDirectory = await join(await documentDir(), EXPORT_DIRECTORY_NAME)
  const exportFileName = `nebula-alert-log-${Date.now()}.json`

  await mkdir(exportDirectory, { recursive: true })
  const payload = serializeAlertLog(events, sourceHealth, createExportSessionId(), Date.now())
  await writeTextFile(await join(exportDirectory, exportFileName), payload)
}
