export interface BigFile {
  name: string
  size: number
  createdMs: number
  modifiedMs: number
}

export interface FolderNode {
  name: string
  path: string
  /** Байти, рекурсивно. */
  size: number
  /** Рекурсивно. */
  fileCount: number
  /** Файли просто в папці, без bigFiles. */
  ownSize: number
  ownFileCount: number
  /** Файли просто в папці, понад config.towerBytes. */
  bigFiles: BigFile[]
  createdMs: number
  /** Найновіший файл усередині; якщо файлів немає, дата самої папки. */
  modifiedMs: number
  denied: boolean
  children: FolderNode[]
}

export interface Volume {
  /** Серійний номер тома: літера диска може змінитися. */
  id: string
  root: string
  label: string
  kind: 'fixed' | 'removable'
}
