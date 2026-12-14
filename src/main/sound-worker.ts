import { parentPort, workerData } from 'node:worker_threads'
import { renderSound } from '@shared/soundLibrary'

// Synthesis takes longer than a frame. Keep both playback and the main process responsive.
const samples = renderSound(workerData as string)
parentPort!.postMessage(samples, [samples.buffer])
