import type { Config } from '../shared/config'
import type { FileKind, FolderNode, KindCounts, KnownFolders, SpecialId, Volume } from '../shared/types'

/** What must be known about the computer to judge a folder. */
export interface Surroundings {
  volume: Volume
  known: KnownFolders
}

interface NameRule {
  place: SpecialId
  matches: (path: string[], around: Surroundings, config: Config) => boolean
  /** A small folder with such a name is an ordinary one. */
  onlyLarge?: true
  /** A folder is this place too when most of it is such a child. */
  passesToParent?: true
}

/** The first match wins. */
const NAME_RULES: NameRule[] = [
  {
    place: 'townHall',
    matches: (path, { volume }, config) =>
      volume.isSystem && isSame(path.slice(0, -1), volume.root) && isNamed(path, config.special.names.townHall)
  },
  { place: 'market', matches: (path, { known }) => isSame(path, known.desktop) },
  { place: 'port', matches: (path, { known }) => isSame(path, known.downloads) },
  {
    place: 'airfield',
    matches: (path, { known }, config) =>
      known.cloud.some((folder) => isSame(path, folder)) || isNamed(path, config.special.names.airfield)
  },
  named('funPark'),
  named('panelHouse'),
  { ...named('fortress'), onlyLarge: true },
  { ...named('station'), onlyLarge: true },
  { ...named('post'), onlyLarge: true },
  { ...named('factory'), onlyLarge: true },
  {
    place: 'recycling',
    matches: (path, { known }, config) =>
      isSame(path, known.temp) || isNamed(path, config.special.names.recycling),
    onlyLarge: true,
    passesToParent: true
  }
]

/** The first match wins. */
const CONTENT_RULES: [FileKind, SpecialId][] = [
  ['photo', 'garden'],
  ['video', 'cinema'],
  ['music', 'concertHall'],
  ['document', 'library'],
  ['archive', 'warehouse']
]

/** Whether folders become this place because of the kind of their files, and never by name. */
export function isPlaceByContent(place: SpecialId): boolean {
  return CONTENT_RULES.some(([, byContent]) => byContent === place)
}

/** The special place that the folder is, or null for an ordinary one. */
export function specialFor(
  node: FolderNode,
  around: Surroundings,
  config: Config,
  insidePersonal = true
): SpecialId | null {
  const itself = specialItself(node, around, config, insidePersonal)
  // Too small for the place in its name: it is an ordinary folder, whatever is inside.
  if (itself || ruleFor(node, around, config)) return itself
  return specialByLargestChild(node, around, config)
}

/**
 * The same without the largest child: that place moves to the child as soon as the folder is divided.
 * `insidePersonal` is false when a folder above does not hold personal files.
 */
export function specialItself(
  node: FolderNode,
  around: Surroundings,
  config: Config,
  insidePersonal = true
): SpecialId | null {
  // Also a folder that could not be read: nothing is known about it.
  if (node.fileCount === 0) return null
  // The name already says what is inside, so a small cache of pictures is not a garden either.
  if (ruleFor(node, around, config)) return specialByName(node, around, config)
  return (
    (isOwnProject(node, around, config) ? 'workshop' : null) ??
    (insidePersonal && holdsPersonalFiles(node, around, config)
      ? specialByContent(node.kinds, node.fileCount, config)
      : null)
  )
}

/**
 * Whether the kinds of files say what the folder is: pictures of a program, a game or a project are not an album.
 * Folders above are judged only by their names, so for them the caller has to ask too.
 */
export function holdsPersonalFiles(node: FolderNode, { volume, known }: Surroundings, config: Config): boolean {
  const path = segmentsOf(node.path)
  // A drive is not a folder: a stray file in its root says nothing about the rest.
  if (isSame(path, volume.root)) return true
  if (node.hasGit || isInProgram(path, config)) return false
  const { names, gameFolders } = config.special
  if (path.some((_, i) => isNamed(path.slice(0, i + 1), [...gameFolders, ...names.funPark]))) return false
  // Installers are often unpacked there.
  return !node.hasLibrary || isSame(path, known.desktop) || isSame(path, known.downloads)
}

export function specialByName(node: FolderNode, around: Surroundings, config: Config): SpecialId | null {
  const rule = ruleFor(node, around, config)
  return rule && isLargeEnough(node, rule, config) ? rule.place : null
}

/** What the name says, even if the folder is too small to be that place. */
export function placeInName(node: FolderNode, around: Surroundings, config: Config): SpecialId | null {
  return ruleFor(node, around, config)?.place ?? null
}

function isLargeEnough({ size }: FolderNode, { onlyLarge }: NameRule, config: Config): boolean {
  return !onlyLarge || size >= config.special.minNamedBytes
}

export function specialByContent(kinds: KindCounts, fileCount: number, config: Config): SpecialId | null {
  const { enoughFiles, minKindShare } = config.special
  for (const [kind, place] of CONTENT_RULES) {
    const count = kinds[kind] ?? 0
    if (count >= enoughFiles[kind] && count >= fileCount * minKindShare) return place
  }
  return null
}

/** A git project that the user works on, not one that a program keeps for itself. */
export function isOwnProject(node: FolderNode, _around: Surroundings, config: Config): boolean {
  return node.hasGit && !isInProgram(segmentsOf(node.path), config)
}

function isInProgram(path: string[], config: Config): boolean {
  const programs = config.special.programFolders.map((name) => name.toLowerCase())
  return path.some((name) => name.startsWith('.') || programs.includes(name))
}

/** `Google` with little else than `Chrome` inside is a station too. */
function specialByLargestChild(node: FolderNode, around: Surroundings, config: Config): SpecialId | null {
  if (node.fileCount === 0 || node.children.length > config.special.maxChildrenOfParent) return null
  if (isHomeOrUsers(node, around, config)) return null
  let largest: FolderNode | null = null
  for (const child of node.children) {
    if (child.size > (largest?.size ?? 0)) largest = child
  }
  if (!largest || largest.size < node.size * config.special.minChildShare) return null
  const rule = ruleFor(largest, around, config)
  return rule?.passesToParent && isLargeEnough(largest, rule, config) ? rule.place : null
}

/** Somebody's home folder, or the folder with all of them. */
function isHomeOrUsers({ path }: FolderNode, { volume, known }: Surroundings, config: Config): boolean {
  const segments = segmentsOf(path)
  if (isSame(segments, known.home)) return true
  if (!volume.isSystem) return false
  const users = [...segmentsOf(volume.root), config.special.usersFolder.toLowerCase()]
  return segments.length <= users.length + 1 && users.every((name, i) => name === segments[i])
}

function ruleFor(node: FolderNode, around: Surroundings, config: Config): NameRule | undefined {
  const path = segmentsOf(node.path)
  return NAME_RULES.find((rule) => rule.matches(path, around, config))
}

/** A place that is known only by the names in the config. */
function named(place: keyof Config['special']['names']): NameRule {
  return {
    place,
    matches: (path, _around, config) => isNamed(path, config.special.names[place]),
    passesToParent: true
  }
}

/** The names in a path, in lower case. A slash at the end does not matter. */
function segmentsOf(path: string): string[] {
  return path.toLowerCase().split('\\').filter(Boolean)
}

function isSame(path: string[], other: string | undefined): boolean {
  if (other === undefined) return false
  const segments = segmentsOf(other)
  return segments.length === path.length && segments.every((name, i) => name === path[i])
}

/** Whether the path ends with one of the names from the config. */
function isNamed(path: string[], names: string[]): boolean {
  return names.some((name) => {
    const pattern = segmentsOf(name)
    const end = path.slice(-pattern.length)
    return end.length === pattern.length && pattern.every((part, i) => fits(end[i] ?? '', part))
  })
}

function fits(name: string, pattern: string): boolean {
  return pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : name === pattern
}
