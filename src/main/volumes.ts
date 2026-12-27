import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Volume } from '../shared/types'

/** A Win32_LogicalDisk row. */
interface LogicalDisk {
  DeviceID: string
  DriveType: number
  VolumeName: string | null
  VolumeSerialNumber: string | null
}

/** Windows DriveType values; the rest (network, optical) are not shown. */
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

const systemDrive = (): string => process.env.SystemDrive ?? 'C:'

function toVolume(id: string, letter: string, name: string | null, kind: Volume['kind']): Volume {
  const root = `${letter}\\`
  const label = name ? `${name} (${letter})` : `Диск ${letter}`
  return { id, root, label, kind, isSystem: root.startsWith(systemDrive()) }
}

export function parseVolumes(json: string): Volume[] {
  if (!json.trim()) return []
  // ConvertTo-Json returns a single disk as an object, not an array.
  const parsed = JSON.parse(json) as LogicalDisk | LogicalDisk[]
  const disks = Array.isArray(parsed) ? parsed : [parsed]
  return disks.flatMap((disk) => {
    const kind = KINDS[disk.DriveType]
    // No serial number: an empty card reader or an inaccessible volume.
    if (!kind || !disk.VolumeSerialNumber) return []
    return [toVolume(disk.VolumeSerialNumber, disk.DeviceID, disk.VolumeName, kind)]
  })
}

/** Local volumes. If Windows did not answer, only the system one. */
export async function listVolumes(query: () => Promise<string> = queryDisks): Promise<Volume[]> {
  try {
    const volumes = parseVolumes(await query())
    if (volumes.length > 0) return volumes
  } catch {
    // The fallback is below.
  }
  const letter = systemDrive()
  return [toVolume(letter, letter, null, 'fixed')]
}
