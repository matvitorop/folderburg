import { Worker } from 'node:worker_threads'
import { expect, test } from 'vitest'
import { followScan } from '../src/main/scan/followScan'

/** A real thread that runs the given code; `send` sends a message. */
function threadWith(code: string): Worker {
  return new Worker(`const send = (message) => require('node:worker_threads').parentPort.postMessage(message); ${code}`, {
    eval: true
  })
}

const progress = "send({ type: 'progress', progress: { share: 0.5 } });"

test('tells about the progress and gives the city', async () => {
  const seen: unknown[] = []
  const thread = threadWith(`${progress} send({ type: 'city', city: 'the city', design: 'the design' })`)
  expect(await followScan(thread, (next) => seen.push(next))).toMatchObject({ city: 'the city', design: 'the design' })
  expect(seen).toEqual([{ share: 0.5 }])
})

test('a thread that stops without a city is a failure', async () => {
  await expect(followScan(threadWith(progress), () => {})).rejects.toThrow('The scan stopped before it finished')
})

test('there is no progress after a crash', async () => {
  const events: string[] = []
  const thread = threadWith(`${progress} throw new Error('made up')`)
  // The main process is busy while the thread works and dies: then the error overtakes the messages.
  thread.on('online', () => {
    const until = Date.now() + 300
    while (Date.now() < until);
  })
  const exited = new Promise((resolve) => thread.on('exit', resolve))
  await followScan(thread, () => events.push('progress')).catch((error: Error) => events.push(error.message))
  await exited
  expect(events.at(-1)).toBe('made up')
})
