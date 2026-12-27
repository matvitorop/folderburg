import type { Config } from '../shared/config'
import type { Bank, FolderNode, ScannedPart, ScannedVolume } from '../shared/types'
import { addKinds } from './fileKinds'

const STEAM_LIBRARY = 'steamapps'

const PART_LABELS: Record<Bank, string> = { system: 'система', user: 'твої файли' }

/** Splits the system drive between the two banks of the river. Any other drive stays whole. */
export function partitionVolume(scanned: ScannedVolume, config: Config): ScannedPart[] {
  const { volume, tree } = scanned
  if (!volume.isSystem) return [{ bank: 'user', scanned }]

  const systemNames = new Set(config.systemFolders.map((name) => name.toLowerCase()))
  const systemFolders: FolderNode[] = []
  const userFolders: FolderNode[] = []
  const libraries: FolderNode[] = []
  for (const child of tree.children) {
    if (systemNames.has(child.name.toLowerCase())) systemFolders.push(takeLibraries(child, libraries))
    else userFolders.push(child)
  }

  const makePart = (bank: Bank, part: FolderNode): ScannedPart => ({
    bank,
    scanned: {
      volume: { ...volume, id: `${volume.id}|${bank}`, label: `${volume.label}: ${PART_LABELS[bank]}` },
      tree: part
    }
  })
  // Files that lie directly in the root of the system drive belong to the system.
  const withoutFiles: FolderNode = { ...tree, ownSize: 0, ownFileCount: 0, bigFiles: [], ownKinds: {} }
  return [
    makePart('system', withChildren(tree, systemFolders)),
    makePart('user', withChildren(withoutFiles, [...userFolders, ...libraries]))
  ].filter((part) => part.scanned.tree.children.length > 0 || part.scanned.tree.fileCount > 0)
}

/** Returns the folder without the Steam libraries inside it and adds them to `libraries`. */
function takeLibraries(node: FolderNode, libraries: FolderNode[]): FolderNode {
  const children: FolderNode[] = []
  let changed = false
  for (const child of node.children) {
    if (child.name.toLowerCase() === STEAM_LIBRARY) {
      libraries.push(child)
      changed = true
      continue
    }
    const rest = takeLibraries(child, libraries)
    if (rest !== child) changed = true
    children.push(rest)
  }
  // Untouched folders are shared with the input: a system drive has hundreds of thousands of them.
  return changed ? withChildren(node, children) : node
}

/** A copy of the folder with other subfolders and new totals. */
function withChildren(node: FolderNode, children: FolderNode[]): FolderNode {
  const result: FolderNode = {
    ...node,
    children,
    size: node.ownSize,
    fileCount: node.ownFileCount,
    kinds: { ...node.ownKinds }
  }
  let newestFileMs = -Infinity
  for (const file of node.bigFiles) {
    result.size += file.size
    result.fileCount += 1
    newestFileMs = Math.max(newestFileMs, file.modifiedMs)
  }
  for (const child of children) {
    result.size += child.size
    result.fileCount += child.fileCount
    addKinds(result.kinds, child.kinds)
    if (child.fileCount > 0) newestFileMs = Math.max(newestFileMs, child.modifiedMs)
  }
  // The scanner does not keep the dates of small own files, so with them the old date stays.
  if (node.ownFileCount === 0 && result.fileCount > 0) result.modifiedMs = newestFileMs
  return result
}
