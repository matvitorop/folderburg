import type { CitySnapshot, ScanStatus } from './types'

export interface CityState {
  snapshot: CitySnapshot | null
  status: ScanStatus
}

/** Contract between the window and the main process. Methods are added along with features. */
export interface CityApi {
  getState(): Promise<CityState>
  /** Returns the unsubscribe function. */
  onSnapshot(callback: (snapshot: CitySnapshot) => void): () => void
  /** Returns the unsubscribe function. */
  onStatus(callback: (status: ScanStatus) => void): () => void
}

/** IPC channel names. */
export const channels = {
  state: 'city:state',
  snapshot: 'city:snapshot',
  status: 'city:status'
} as const

declare global {
  interface Window {
    cityApi: CityApi
  }
}
