import type { Config } from '../shared/config'
import type {
  CityDesign,
  FolderNode,
  KindCounts,
  KnownFolders,
  PlaceInfo,
  Plot,
  ScannedVolume,
  SpecialId
} from '../shared/types'
import { kindOf } from './fileKinds'
import {
  holdsPersonalFiles,
  isOwnProject,
  isPlaceByContent,
  placeInName,
  specialByContent,
  specialFor,
  specialItself,
  type Surroundings
} from './special'

type BuildingPlot = Extract<Plot, { type: 'building' }>

/** What a folder is when its contents become plots. */
interface Role {
  special: SpecialId | null
  /** False for programs, games and projects, and for everything inside them. */
  isPersonal: boolean
  /** Would be a special place by its content, but the folder around it has enough larger ones. */
  isSurplus: boolean
  /** The places that have a landmark in a district above. */
  landmarksAbove: ReadonlySet<SpecialId>
}

/** A folder building that may still be replaced with a district. */
interface Candidate {
  node: FolderNode
  role: Role
  hasProjects: boolean
  siblings: Plot[]
  index: number
}

/** Their contents would tell nothing new. Single games are found by `isAtomic`. */
const NEVER_DIVIDED: readonly SpecialId[] = [
  'townHall',
  'panelHouse',
  'post',
  'station',
  'fortress',
  'factory',
  'recycling'
]

/** Every project and every game says something of its own, however many there are. */
const UNLIMITED: readonly SpecialId[] = ['workshop', 'funPark']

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
 * Folders with the user's projects inside go first, so that the projects are visible.
 * With a saved design the split stays as it was, whatever the sizes and the quota are now.
 */
export function splitVolume(
  { volume, tree }: ScannedVolume,
  quota: number,
  config: Config,
  saved: CityDesign | null = null,
  known: KnownFolders = { cloud: [] }
): Plot {
  const savedDistricts = saved ? districtsIn(saved, volume.id) : null
  const candidates: Candidate[] = []
  const around: Surroundings = { volume, known }
  const projectsIn = countProjects(tree, around, config)
  const idOf = (path: string): string => `${volume.id}|${path}`

  /** Turns the contents of a folder into plots and remembers which of them can be split later. */
  function unfold(node: FolderNode, name: string, { special, isPersonal, isSurplus, landmarksAbove }: Role): Plot[] {
    const plots: Plot[] = []
    const landmarks = special ? new Set([...landmarksAbove, special]) : landmarksAbove
    if (special && (!landmarksAbove.has(special) || UNLIMITED.includes(special))) {
      plots.push(landmarkOf(node, special))
    }
    if (node.ownFileCount > 0) {
      const looseSpecial =
        isPersonal && !isSurplus ? specialByContent(looseKinds(node), node.ownFileCount, config) : null
      plots.push({
        type: 'building',
        id: `${idOf(node.path)}|loose`,
        kind: 'loose',
        info: { ...infoOf(node), name: `Файли в «${name}»`, size: node.ownSize, fileCount: node.ownFileCount },
        // A landmark already says it.
        special: looseSpecial && landmarks.has(looseSpecial) ? null : looseSpecial,
        windows: node.ownFileCount,
        projects: 0
      })
    }
    for (const file of node.bigFiles) {
      const path = joinPath(node.path, file.name)
      plots.push({
        type: 'building',
        id: idOf(path),
        kind: 'tower',
        info: { ...file, path, fileCount: 1, denied: false },
        special: null,
        windows: 1,
        projects: 0
      })
    }

    const folders = [...node.children].sort(largestFirst)
    const { separate, merged } = divideFolders(folders)
    const ofKind = new Map<SpecialId, number>()
    // The largest come first.
    for (const child of separate) {
      const found = specialItself(child, around, config, isPersonal)
      const same = found ? (ofKind.get(found) ?? 0) : 0
      if (found) ofKind.set(found, same + 1)
      const isChildSurplus = found !== null && isPlaceByContent(found) && same >= config.special.maxOfKindInFolder
      const itself = isChildSurplus ? null : found
      const role: Role = {
        special: itself,
        isPersonal: isPersonal && holdsPersonalFiles(child, around, config),
        isSurplus: isChildSurplus,
        landmarksAbove: landmarks
      }
      // A project inside a project is a part of it.
      const projects = itself === 'workshop' ? 0 : (projectsIn.get(child) ?? 0)
      if (savedDistricts) {
        if (savedDistricts.has(idOf(child.path)) && hasContent(child)) {
          plots.push(districtOf(child, unfold(child, child.name, role)))
          continue
        }
      } else if (canSplit(child, volume.root) && !isUndivided(child)) {
        const hasProjects = projects > 0
        candidates.push({ node: child, role, hasProjects, siblings: plots, index: plots.length })
      }
      plots.push({
        type: 'building',
        id: idOf(child.path),
        kind: 'folder',
        info: infoOf(child),
        // The name of a cache or a tool already says that a program keeps it.
        isPersonal: role.isPersonal && placeInName(child, around, config) === null,
        special: isChildSurplus ? null : specialFor(child, around, config, isPersonal),
        windows: child.fileCount,
        projects
      })
    }
    if (merged.length > 0) {
      const info = mergedInfo(node.path, merged)
      plots.push({
        type: 'building',
        id: `${idOf(node.path)}|merged`,
        kind: 'merged',
        info,
        special: null,
        windows: info.fileCount,
        projects: merged.reduce((sum, folder) => sum + (projectsIn.get(folder) ?? 0), 0)
      })
    }
    return plots
  }

  /** Also one that is too small to be special: its contents tell nothing new either. */
  function isUndivided(node: FolderNode): boolean {
    const place = placeInName(node, around, config)
    return place !== null && NEVER_DIVIDED.includes(place)
  }

  /** Shows what the district around it is. Its size is counted in the other buildings. */
  function landmarkOf(node: FolderNode, special: SpecialId): BuildingPlot {
    const id = `${idOf(node.path)}|landmark`
    return { type: 'building', id, kind: 'landmark', info: infoOf(node), special, windows: node.fileCount, projects: 0 }
  }

  /**
   * Too many folders: the smallest are merged, but not the newest projects,
   * and never one that already has a place of its own.
   */
  function divideFolders(folders: FolderNode[]): { separate: FolderNode[]; merged: FolderNode[] } {
    if (folders.length <= config.maxChildren) return { separate: folders, merged: [] }
    if (!saved || !savedDistricts) {
      const isProject = (folder: FolderNode): boolean => isOwnProject(folder, around, config)
      const projects = folders.filter(isProject).sort(newestFirst).slice(0, config.maxProjects)
      const others = folders.filter((folder) => !isProject(folder)).slice(0, config.maxChildren - 1)
      const separate = new Set([...projects, ...others])
      return {
        separate: folders.filter((folder) => separate.has(folder)),
        merged: folders.filter((folder) => !separate.has(folder))
      }
    }
    const isKnown = ({ path }: FolderNode): boolean =>
      savedDistricts.has(idOf(path)) || saved.lots[idOf(path)] !== undefined
    return { separate: folders.filter(isKnown), merged: folders.filter((folder) => !isKnown(folder)) }
  }

  function districtOf(node: FolderNode, contents: Plot[]): Plot {
    return { type: 'district', id: idOf(node.path), info: infoOf(node), children: contents }
  }

  // A drive is not a folder, so it is never a special place.
  const children = unfold(tree, volume.label, {
    special: null,
    isPersonal: true,
    isSurplus: false,
    landmarksAbove: new Set()
  })
  let buildings = children.length
  let projectFolders = 0
  while (buildings < quota) {
    const next = takeNext(candidates, projectFolders < config.maxProjectFolders)
    if (!next) break
    const { node, role, hasProjects, siblings, index } = next
    if (hasProjects) projectFolders += 1
    const contents = unfold(node, node.name, role)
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

/** The user's projects in every folder, itself included; folders without them are missing. */
function countProjects(tree: FolderNode, around: Surroundings, config: Config): Map<FolderNode, number> {
  const counts = new Map<FolderNode, number>()
  function count(node: FolderNode): number {
    let projects = 0
    for (const child of node.children) projects += count(child)
    // Whatever is inside a project is a part of it.
    if (isOwnProject(node, around, config)) projects = 1
    if (projects > 0) counts.set(node, projects)
    return projects
  }
  count(tree)
  return counts
}

/** Kinds of the files that have no tower. */
function looseKinds({ ownKinds, bigFiles }: FolderNode): KindCounts {
  const kinds = { ...ownKinds }
  for (const { name } of bigFiles) {
    const kind = kindOf(name)
    if (kind) kinds[kind] = (kinds[kind] ?? 0) - 1
  }
  return kinds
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

function newestFirst(a: FolderNode, b: FolderNode): number {
  return b.modifiedMs - a.modifiedMs || largestFirst(a, b)
}

/** The largest candidate; with `projectsFirst` those with projects inside come before all others. */
function takeNext(candidates: Candidate[], projectsFirst: boolean): Candidate | undefined {
  let best = 0
  candidates.forEach((candidate, index) => {
    const leader = candidates[best]
    if (!leader) return
    const priority = projectsFirst ? Number(leader.hasProjects) - Number(candidate.hasProjects) : 0
    if ((priority || largestFirst(candidate.node, leader.node)) < 0) best = index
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
