/** Усі числові пороги програми. */
export const config = {
  /** Файл, більший за це, отримує власну вежу. */
  towerBytes: 5 * 1024 ** 3
}

export type Config = typeof config
