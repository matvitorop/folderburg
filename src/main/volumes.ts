import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Volume } from '../shared/types'

/** Рядок Win32_LogicalDisk. */
interface LogicalDisk {
  DeviceID: string
  DriveType: number
  VolumeName: string | null
  VolumeSerialNumber: string | null
}

/** Значення DriveType у Windows; решта (мережеві, оптичні) не показуємо. */
const KINDS: Partial<Record<number, Volume['kind']>> = { 2: 'removable', 3: 'fixed' }

const SCRIPT =
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' +
  'Get-CimInstance Win32_LogicalDisk | ' +
  'Select-Object DeviceID,DriveType,VolumeName,VolumeSerialNumber | ' +
  'ConvertTo-Json -Compress'

async function queryDisks(): Promise<string> {
  const { stdout } = await promisify(execFile)(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
    { windowsHide: true }
  )
  return stdout
}

function toVolume(id: string, letter: string, name: string | null, kind: Volume['kind']): Volume {
  return { id, root: `${letter}\\`, label: name ? `${name} (${letter})` : `Диск ${letter}`, kind }
}

export function parseVolumes(json: string): Volume[] {
  if (!json.trim()) return []
  // Один диск ConvertTo-Json віддає об'єктом, а не масивом.
  const parsed = JSON.parse(json) as LogicalDisk | LogicalDisk[]
  const disks = Array.isArray(parsed) ? parsed : [parsed]
  return disks.flatMap((disk) => {
    const kind = KINDS[disk.DriveType]
    // Без серійного номера: порожній картридер або недоступний том.
    if (!kind || !disk.VolumeSerialNumber) return []
    return [toVolume(disk.VolumeSerialNumber, disk.DeviceID, disk.VolumeName, kind)]
  })
}

/** Локальні диски. Якщо Windows не відповіла, лише системний. */
export async function listVolumes(query: () => Promise<string> = queryDisks): Promise<Volume[]> {
  try {
    const volumes = parseVolumes(await query())
    if (volumes.length > 0) return volumes
  } catch {
    // Нижче запасний варіант.
  }
  const letter = process.env.SystemDrive ?? 'C:'
  return [toVolume(letter, letter, null, 'fixed')]
}
