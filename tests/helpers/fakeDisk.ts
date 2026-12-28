import { createRandom } from '../../src/core/random'
import { addKinds } from '../../src/core/fileKinds'
import type { FolderNode, ScannedVolume } from '../../src/shared/types'

export function emptyFolder(name: string, path: string): FolderNode {
  return {
    name,
    path,
    size: 0,
    fileCount: 0,
    ownSize: 0,
    ownFileCount: 0,
    kinds: {},
    ownKinds: {},
    hasGit: false,
    hasLibrary: false,
    bigFiles: [],
    createdMs: 1000,
    modifiedMs: 2000,
    denied: false,
    children: []
  }
}

/** Adds an empty subfolder; call `recount` on the root afterwards. */
export function addFolder(parent: FolderNode, name: string): FolderNode {
  const folder = emptyFolder(name, parent.path.endsWith('\\') ? parent.path + name : `${parent.path}\\${name}`)
  parent.children.push(folder)
  return folder
}

/** The folder and everything inside it, parents first. */
export function foldersOf(tree: FolderNode): FolderNode[] {
  const folders = [tree]
  for (const folder of folders) folders.push(...folder.children)
  return folders
}

/** Updates the totals after a change. */
export function recount(tree: FolderNode): void {
  for (const folder of foldersOf(tree).reverse()) {
    folder.size = folder.ownSize + folder.children.reduce((sum, child) => sum + child.size, 0)
    folder.fileCount = folder.ownFileCount + folder.children.reduce((sum, child) => sum + child.fileCount, 0)
    folder.kinds = { ...folder.ownKinds }
    for (const child of folder.children) addKinds(folder.kinds, child.kinds)
  }
}

/**
 * A made-up nested tree of `count` folders, each with files of its own.
 * `chainShare` of them grow from recent folders: half makes the tree about 30 levels deep.
 */
export function makeTree(count: number, root = 'C:\\', chainShare = 0.5): FolderNode {
  const random = createRandom(count)
  const tree = emptyFolder(root, root)
  const folders = [tree]
  for (let i = 1; i <= count; i += 1) {
    const from = random() < chainShare ? Math.max(0, folders.length - 5) : 0
    const parent = folders[from + Math.floor(random() * (folders.length - from))] ?? tree
    const folder = addFolder(parent, `folder${i}`)
    folder.ownFileCount = 1 + Math.floor(random() * 50)
    // From about 1 KB to 4 GB, small ones are more frequent.
    folder.ownSize = Math.floor(1024 * 2 ** (random() * 22))
    folders.push(folder)
  }
  recount(tree)
  return tree
}

export function makeDisk(id: string, letter: string, folders: number, chainShare?: number): ScannedVolume {
  const root = `${letter}:\\`
  return {
    volume: { id, root, label: `Диск ${letter}:`, kind: 'fixed', isSystem: false, usedBytes: 0 },
    tree: makeTree(folders, root, chainShare)
  }
}

/** Half of the folders are in Windows and Program Files, the other half in Users. */
export function makeSystemDisk(id: string, folders: number, chainShare?: number): ScannedVolume {
  const tree = emptyFolder('C:\\', 'C:\\')
  const shares = { Windows: 0.1, 'Program Files': 0.4, Users: 0.5 }
  for (const [name, share] of Object.entries(shares)) {
    tree.children.push({ ...makeTree(Math.round(folders * share), `C:\\${name}`, chainShare), name })
  }
  recount(tree)
  return { volume: { id, root: 'C:\\', label: 'Система (C:)', kind: 'fixed', isSystem: true, usedBytes: 0 }, tree }
}
