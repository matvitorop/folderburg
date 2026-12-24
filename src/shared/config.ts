/** All numeric thresholds of the app. */
export const config = {
  /** A file larger than this gets its own tower. */
  towerBytes: 5 * 1024 ** 3
}

export type Config = typeof config
