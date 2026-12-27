import { parentPort, workerData } from 'node:worker_threads'
import type { City, ScanProgress, Volume } from '../../shared/types'
import { scanAll } from './scanAll'

export type WorkerMessage = { type: 'progress'; progress: ScanProgress } | { type: 'city'; city: City }

function send(message: WorkerMessage): void {
  parentPort?.postMessage(message)
}

const city = scanAll(workerData as Volume[], {
  onProgress: (progress) => send({ type: 'progress', progress })
})
send({ type: 'city', city })
