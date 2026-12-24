export interface BigFile {
  name: string
  size: number
  createdMs: number
  modifiedMs: number
}

export interface FolderNode {
  name: string
  path: string
  /** Bytes, recursive. */
  size: number
  /** Recursive. */
  fileCount: number
  /** Files directly in the folder, excluding bigFiles. */
  ownSize: number
  ownFileCount: number
  /** Files directly in the folder, larger than config.towerBytes. */
  bigFiles: BigFile[]
  createdMs: number
  /** The newest file inside; if there are no files, the folder's own date. */
  modifiedMs: number
  denied: boolean
  children: FolderNode[]
}

export interface Volume {
  /** Volume serial number: the drive letter can change. */
  id: string
  root: string
  label: string
  kind: 'fixed' | 'removable'
}
