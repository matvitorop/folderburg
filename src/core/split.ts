import type { Config } from '../shared/config'
import type { CityDesign, FolderNode, PlaceInfo, Plot, ScannedVolume } from '../shared/types'

/** A folder building that may still be replaced with a district. */
interface Candidate {
  node: FolderNode
  siblings: Plot[]
  index: number
}

/** Shares the building limit between volumes: min for each, the rest in proportion to size. */
export function allocateQuotas(sizes: number[], total: number, min: number): number[] {
  const totalSize = sizes.reduce((sum, size) => sum + size, 0)
  const rest = total - sizes.length * min
  if (totalSize === 0 || rest < 0) return sizes.map(() => min)
  return sizes.map((size) => min + Math.floor((rest * size) / totalSize))
}

/** Folders that always stay one building: system, technical, and single Steam games. */
export function isAtomic(node: FolderNode, volumeRoot: string): boolean {
  const name = node.name.toLowerCase()
  if (name === 'node_modules' || name === '.git') return true
  const path = node.path.toLowerCase()
  if (path === joinPath(volumeRoot, 'Windows').toLowerCase()) return true
  const parent = path.slice(0, path.lastIndexOf('\\'))
  return parent.endsWith('\\steamapps\\common')
}

/**
 * Splits the largest folders of a volume into districts until there are enough buildings.
 * With a saved design the split stays as it was, whatever the sizes and the quota are now.
 */
export function splitVolume(
  { volume, tree }: ScannedVolume,
  quota: number,
  config: Config,
  saved: CityDesign | null = null
): Plot {
  const savedDistricts = saved ? districtsIn(saved, volume.id) : null
  const candidates: Candidate[] = []
  const idOf = (path: string): string => `${volume.id}|${path}`

  /** Turns the contents of a folder into plots and remembers which of them can be split later. */
  function unfold(node: FolderNode, name: string): Plot[] {
    const plots: Plot[] = []
    if (node.ownFileCount > 0) {
      plots.push({
        type: 'building',
        id: `${idOf(node.path)}|loose`,
        kind: 'loose',
        info: { ...infoOf(node), name: `Файли в «${name}»`, size: node.ownSize, fileCount: node.ownFileCount }
      })
    }
    for (const file of node.bigFiles) {
      const path = joinPath(node.path, file.name)
      plots.push({
        type: 'building',
        id: idOf(path),
        kind: 'tower',
        info: { ...file, path, fileCount: 1, denied: false }
      })
    }

    const folders = [...node.children].sort(largestFirst)
    const { separate, merged } = divideFolders(folders)
    for (const child of separate) {
      if (savedDistricts) {
        if (savedDistricts.has(idOf(child.path)) && hasContent(child)) {
          plots.push(districtOf(child, unfold(child, child.name)))
          continue
        }
      } else if (canSplit(child, volume.root)) {
        candidates.push({ node: child, siblings: plots, index: plots.length })
      }
      plots.push({ type: 'building', id: idOf(child.path), kind: 'folder', info: infoOf(child) })
    }
    if (merged.length > 0) {
      plots.push({
        type: 'building',
        id: `${idOf(node.path)}|merged`,
        kind: 'merged',
        info: mergedInfo(node.path, merged)
      })
    }
    return plots
  }

  /** Too many folders: the smallest are merged, but never one that already has a place of its own. */
  function divideFolders(folders: FolderNode[]): { separate: FolderNode[]; merged: FolderNode[] } {
    if (folders.length <= config.maxChildren) return { separate: folders, merged: [] }
    if (!saved || !savedDistricts) {
      return { separate: folders.slice(0, config.maxChildren - 1), merged: folders.slice(config.maxChildren - 1) }
    }
    const isKnown = ({ path }: FolderNode): boolean =>
      savedDistricts.has(idOf(path)) || saved.lots[idOf(path)] !== undefined
    return { separate: folders.filter(isKnown), merged: folders.filter((folder) => !isKnown(folder)) }
  }

  function districtOf(node: FolderNode, contents: Plot[]): Plot {
    return { type: 'district', id: idOf(node.path), info: infoOf(node), children: contents }
  }

  const children = unfold(tree, volume.label)
  let buildings = children.length
  while (buildings < quota) {
    const next = takeLargest(candidates)
    if (!next) break
    const { node, siblings, index } = next
    const contents = unfold(node, node.name)
    siblings[index] = districtOf(node, contents)
    buildings += contents.length - 1
  }

  return {
    type: 'district',
    id: idOf(tree.path),
    info: { ...infoOf(tree), name: volume.label },
    children
  }
}

/**
 * Folders of a volume that are districts in the design. A tiny district may have got no land,
 * so folders around saved buildings count too.
 */
function districtsIn({ land, lots }: CityDesign, volumeId: string): Set<string> {
  const prefix = `${volumeId}|`
  const districts = new Set(land.districts.map(({ id }) => id).filter((id) => id.startsWith(prefix)))
  for (const id of Object.keys(lots)) {
    if (!id.startsWith(prefix)) continue
    // Paths cannot contain "|": what follows it says that this is a part of the folder's contents.
    const [path = '', part] = id.slice(prefix.length).split('|')
    if (part !== undefined) districts.add(prefix + path)
    for (let end = path.lastIndexOf('\\'); end > 0; end = path.lastIndexOf('\\', end - 1)) {
      const district = prefix + path.slice(0, end)
      // Everything above is already there.
      if (districts.has(district)) break
      districts.add(district)
    }
  }
  return districts
}

/** Anything that gives a building inside the folder. */
function hasContent({ ownFileCount, bigFiles, children }: FolderNode): boolean {
  return ownFileCount > 0 || bigFiles.length > 0 || children.length > 0
}

function canSplit(node: FolderNode, volumeRoot: string): boolean {
  return (
    node.size > 0 &&
    !node.denied &&
    (node.children.length > 0 || node.bigFiles.length > 0) &&
    !isAtomic(node, volumeRoot)
  )
}

/** Plain string comparison: localeCompare depends on the system language. */
function largestFirst(a: FolderNode, b: FolderNode): number {
  if (a.size !== b.size) return b.size - a.size
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0
}

function takeLargest(candidates: Candidate[]): Candidate | undefined {
  let best = 0
  candidates.forEach((candidate, index) => {
    const leader = candidates[best]
    if (leader && largestFirst(candidate.node, leader.node) < 0) best = index
  })
  return candidates.splice(best, 1)[0]
}

function infoOf(node: FolderNode): PlaceInfo {
  const { name, path, size, fileCount, createdMs, modifiedMs, denied } = node
  return { name, path, size, fileCount, createdMs, modifiedMs, denied }
}

function mergedInfo(parentPath: string, folders: FolderNode[]): PlaceInfo {
  const info: PlaceInfo = {
    name: `Ще папок: ${folders.length}`,
    path: parentPath,
    size: 0,
    fileCount: 0,
    createdMs: Infinity,
    modifiedMs: -Infinity,
    denied: false
  }
  for (const folder of folders) {
    info.size += folder.size
    info.fileCount += folder.fileCount
    info.createdMs = Math.min(info.createdMs, folder.createdMs)
    info.modifiedMs = Math.max(info.modifiedMs, folder.modifiedMs)
  }
  return info
}

/** A drive root already ends with a backslash. */
function joinPath(folder: string, name: string): string {
  return folder.endsWith('\\') ? folder + name : `${folder}\\${name}`
}
