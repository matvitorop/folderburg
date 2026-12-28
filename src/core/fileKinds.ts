import { config } from '../shared/config'
import type { FileKind, KindCounts } from '../shared/types'

const kindByExtension = new Map<string, FileKind>()
for (const [kind, extensions] of Object.entries(config.fileKinds) as [FileKind, string[]][]) {
  for (const extension of extensions) kindByExtension.set(extension, kind)
}

const LIBRARY_ENDING = '.dll'

/** Judges by the name only. Runs for every file on the computer, so it must stay cheap. */
export function kindOf(fileName: string): FileKind | null {
  const dot = fileName.lastIndexOf('.')
  // A dot at the start makes a hidden file, not an extension.
  if (dot <= 0) return null
  return kindByExtension.get(fileName.slice(dot + 1).toLowerCase()) ?? null
}

/** Part of a program. Cheap for the same reason. */
export function isLibrary(fileName: string): boolean {
  return fileName.slice(-LIBRARY_ENDING.length).toLowerCase() === LIBRARY_ENDING
}

/** Adds the counts to `total` in place. */
export function addKinds(total: KindCounts, added: KindCounts): void {
  for (const kind in added) {
    const key = kind as FileKind
    total[key] = (total[key] ?? 0) + (added[key] ?? 0)
  }
}
