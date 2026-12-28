import { parentPort, workerData } from 'node:worker_threads'
import type { CityPlan } from '../../core/buildCity'
import type { City, CityDesign, KnownFolders, ScanProgress, Volume } from '../../shared/types'
import { scanAll } from './scanAll'

export interface WorkerInput {
  volumes: Volume[]
  known: KnownFolders
  plan: CityPlan
}

export type WorkerMessage =
  | { type: 'progress'; progress: ScanProgress }
  | { type: 'city'; city: City; design: CityDesign }

function send(message: WorkerMessage): void {
  parentPort?.postMessage(message)
}

const { volumes, known, plan } = workerData as WorkerInput
const { city, design } = scanAll(volumes, plan, {
  known,
  onProgress: (progress) => send({ type: 'progress', progress })
})
send({ type: 'city', city, design })
