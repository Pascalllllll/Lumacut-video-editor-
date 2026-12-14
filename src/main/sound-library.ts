import { randomUUID } from 'node:crypto'
import { lstat, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { app } from 'electron'
import type { MediaAsset } from '@engine/model'
import { soundLibrary } from '@shared/soundLibrary'
import { probeFile } from './media-service'

function synthesize(id: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(join(app.getAppPath(), 'out', 'main', 'sound-worker.js'), {
      workerData: id,
    })
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => reject(new Error('Sound generation stopped unexpectedly.')))
  })
}

async function prepare(id: string): Promise<MediaAsset> {
  const sound = soundLibrary().find((item) => item.id === id)
  if (!sound) throw new Error('Unknown sound.')
  // Project media must survive cache clearing, restarts and weekly catalog changes.
  const dir = join(app.getPath('userData'), 'Sounds', 'v1')
  const path = join(dir, id + '.wav')
  const file = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (file && !file.isFile()) throw new Error('Invalid sound file.')
  if (!file || file.size !== 44 + Math.round(sound.duration * 48000) * 4) {
    await mkdir(dir, { recursive: true })
    const samples = await synthesize(id)
    const temp = path + '.' + randomUUID()
    try {
      await writeFile(temp, samples, { flag: 'wx' })
      await rename(temp, path)
    } finally {
      await rm(temp, { force: true })
    }
  }
  const asset = await probeFile(path)
  if (asset.kind !== 'audio') throw new Error('Invalid sound file.')
  return {
    ...asset,
    name: sound.title,
    tags: [sound.style, sound.kind, ...(sound.bpm ? [sound.bpm + ' BPM'] : [])],
  }
}

// A double-click or adding a sound during preview shares one render. Bound concurrency.
const pending = new Map<string, Promise<MediaAsset>>()
export function prepareSound(id: string) {
  const existing = pending.get(id)
  if (existing) return existing
  if (pending.size >= 3) throw new Error('Wait for a sound to finish loading and try again.')
  const task = prepare(id).finally(() => pending.delete(id))
  pending.set(id, task)
  return task
}
