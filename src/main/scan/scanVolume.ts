import { lstatSync, readdirSync } from 'node:fs'
import type { Dirent, Stats } from 'node:fs'
import { basename, join } from 'node:path'
import { addKinds, isLibrary, kindOf } from '../../core/fileKinds'
import { config } from '../../shared/config'
import type { FolderNode } from '../../shared/types'

/** Everything the scanner can do with a disk: read a folder listing and metadata. */
export interface ScanFs {
  readdirSync(path: string): Dirent[]
  lstatSync(path: string): Stats
}

const diskFs: ScanFs = {
  readdirSync: (path) => readdirSync(path, { withFileTypes: true }),
  lstatSync: (path) => lstatSync(path)
}

/** Walks a folder recursively. Synchronous, because it runs in a background thread. */
export function scanVolume(
  root: string,
  options: {
    fs?: ScanFs
    towerBytes?: number
    /** Called every config.progress.everyFolders folders and at the end, with the totals so far. */
    onProgress?: (folders: number, files: number, bytes: number) => void
  } = {}
): FolderNode {
  const { fs = diskFs, towerBytes = config.towerBytes, onProgress } = options
  let folders = 0
  let files = 0
  let bytes = 0

  function statOrNull(path: string): Stats | null {
    try {
      return fs.lstatSync(path)
    } catch {
      return null
    }
  }

  function scanFolder(path: string, name: string, stats: Stats | null): FolderNode {
    const node: FolderNode = {
      name,
      path,
      size: 0,
      fileCount: 0,
      ownSize: 0,
      ownFileCount: 0,
      bigFiles: [],
      kinds: {},
      ownKinds: {},
      hasGit: false,
      hasLibrary: false,
      createdMs: stats?.birthtimeMs ?? 0,
      modifiedMs: stats?.mtimeMs ?? 0,
      denied: false,
      children: []
    }

    let entries: Dirent[]
    try {
      entries = fs.readdirSync(path)
    } catch {
      node.denied = true
      return node
    }

    let newestFileMs = -Infinity
    for (const entry of entries) {
      // A folder in a clone, a file in a worktree or a submodule.
      if (entry.name === '.git') node.hasGit = true
      const entryPath = join(path, entry.name)
      // Take the type from lstat, not Dirent: Dirent reports the OneDrive folder as a link.
      const entryStats = statOrNull(entryPath)
      if (!entryStats || entryStats.isSymbolicLink()) continue

      if (entryStats.isDirectory()) {
        const child = scanFolder(entryPath, entry.name, entryStats)
        node.children.push(child)
        node.size += child.size
        node.fileCount += child.fileCount
        addKinds(node.kinds, child.kinds)
        if (child.fileCount > 0) newestFileMs = Math.max(newestFileMs, child.modifiedMs)
      } else if (entryStats.isFile()) {
        const { size, birthtimeMs: createdMs, mtimeMs: modifiedMs } = entryStats
        files += 1
        bytes += size
        node.size += size
        node.fileCount += 1
        if (isLibrary(entry.name)) node.hasLibrary = true
        const kind = kindOf(entry.name)
        if (kind) node.ownKinds[kind] = (node.ownKinds[kind] ?? 0) + 1
        newestFileMs = Math.max(newestFileMs, modifiedMs)
        if (size > towerBytes) {
          node.bigFiles.push({ name: entry.name, size, createdMs, modifiedMs })
        } else {
          node.ownSize += size
          node.ownFileCount += 1
        }
      }
    }
    addKinds(node.kinds, node.ownKinds)
    if (node.fileCount > 0) node.modifiedMs = newestFileMs

    folders += 1
    if (folders % config.progress.everyFolders === 0) onProgress?.(folders, files, bytes)
    return node
  }

  // For a drive root ("C:\") basename is empty.
  const tree = scanFolder(root, basename(root) || root, statOrNull(root))
  onProgress?.(folders, files, bytes)
  return tree
}
