import { statSync } from 'node:fs'
import { join } from 'node:path'
import type { KnownFolders } from '../shared/types'

type SystemFolder = 'desktop' | 'downloads' | 'temp' | 'home'

const SYSTEM_FOLDERS: SystemFolder[] = ['desktop', 'downloads', 'temp', 'home']
const CLOUD_VARIABLES = ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']

/** Asks the system, because these folders can be moved to OneDrive or have a localized name. */
export function findKnownFolders(getPath: (name: SystemFolder) => string, env: NodeJS.ProcessEnv): KnownFolders {
  // OneDrive repeats one of the other two.
  const cloud = new Set(CLOUD_VARIABLES.flatMap((name) => env[name] || []))
  const known: KnownFolders = { cloud: [...cloud] }
  for (const name of SYSTEM_FOLDERS) {
    try {
      known[name] = getPath(name)
    } catch {
      // The system does not know this folder.
    }
  }
  return known
}

/** Only for tests: the known folders of a made-up disk. */
export function knownFoldersIn(root: string): KnownFolders {
  const known: KnownFolders = { cloud: [] }
  const desktop = join(root, 'Desktop')
  const downloads = join(root, 'Downloads')
  if (isFolder(desktop)) known.desktop = desktop
  if (isFolder(downloads)) known.downloads = downloads
  return known
}

function isFolder(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false
}
