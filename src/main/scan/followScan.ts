import type { Worker } from 'node:worker_threads'
import type { City, CityDesign, ScanProgress } from '../../shared/types'
import type { WorkerMessage } from './worker'

/** Resolves with the city, or rejects if the background thread died before finishing. */
export function followScan(
  thread: Worker,
  onProgress: (progress: ScanProgress) => void
): Promise<{ city: City; design: CityDesign }> {
  return new Promise((resolve, reject) => {
    let hasCrashed = false
    thread.on('message', (message: WorkerMessage) => {
      // When this process is busy, a crash overtakes the messages before it: they must not look like a running scan.
      if (hasCrashed) return
      if (message.type === 'city') resolve(message)
      else onProgress(message.progress)
    })
    thread.on('error', (error) => {
      hasCrashed = true
      reject(error)
    })
    thread.on('exit', () => reject(new Error('The scan stopped before it finished')))
  })
}
