import { LoudnessMeter } from './loudness'

const rate = 48000
const tau = Math.PI * 2
const frames = (seconds: number) => Math.round(rate * seconds)

export function randomSource(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

// Small additive wavetables keep the instrument cost independent of the harmonic count.
const harmonics = {
  bass: [1, 0.38, 0.21, 0.08, 0.04],
  reed: [1, 0.05, 0.28, 0.04, 0.13, 0.02, 0.05],
  keys: [1, 0.24, 0.09, 0.15, 0.01, 0.035],
  pad: [1, 0.45, 0.3, 0.2, 0.13, 0.09, 0.08, 0.06, 0.03],
  mallet: [1, 0.01, 0.02, 0.33, 0.01, 0.01, 0.04],
  sine: [1],
}
export type Voice = keyof typeof harmonics
const size = 8192
const tables = new Map<Voice, Float32Array>()

function wave(voice: Voice) {
  let table = tables.get(voice)
  if (!table) {
    table = new Float32Array(size)
    for (const [index, weight] of harmonics[voice].entries()) {
      for (let i = 0; i < size; i++) {
        table[i] = table[i]! + weight * Math.sin((tau * i * (index + 1)) / size)
      }
    }
    tables.set(voice, table)
  }
  return table
}

/** A single bounded offline render. All event times and envelope lengths are in seconds. */
export class SoundMix {
  private readonly left: Float32Array
  private readonly right: Float32Array
  private readonly random: () => number

  constructor(duration: number, seed: number) {
    this.left = new Float32Array(frames(duration))
    this.right = new Float32Array(frames(duration))
    this.random = randomSource(seed)
  }

  note(voice: Voice, time: number, duration: number, midi: number, gain: number, pan = 0) {
    const start = frames(time)
    const length = Math.min(frames(duration), this.left.length - start)
    const pad = voice === 'pad'
    const attack = frames(pad ? 0.28 : 0.006)
    const release = frames(pad ? 0.42 : 0.07)
    const decay = { bass: 1, reed: 1.5, keys: 2.4, pad: 0.25, mallet: 5, sine: 2 }[voice]
    const step = (size * 440 * 2 ** ((midi - 69) / 12)) / rate
    const table = wave(voice)
    const fade = Math.exp(-decay / rate)
    let amplitude = gain
    for (let i = 0; i < length; i++) {
      const phase = i * step
      let val = table[phase & (size - 1)]!
      // A detuned second oscillator on sustained chords gives them slow movement.
      if (pad) val = 0.6 * val + 0.4 * table[(phase * 1.003) & (size - 1)]!
      const sample = amplitude * Math.min(1, i / attack, (length - 1 - i) / release) * val
      amplitude *= fade
      this.left[start + i]! += sample * (1 - pan)
      this.right[start + i]! += sample * (1 + pan)
    }
  }

  // Exponential pitch sweep for transients, sub drops and rising tones.
  sweep(time: number, duration: number, from: number, to: number, gain: number, rise = false) {
    const start = frames(time)
    const length = Math.min(frames(duration), this.left.length - start)
    const glide = (to / from) ** (1 / length)
    let step = (tau * from) / rate
    let phase = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      const env = rise ? t ** 2 : (1 - t) ** 3
      const sample = gain * env * Math.sin(phase) * Math.min(1, i / 40, (length - 1 - i) / 150)
      phase += step
      step *= glide
      this.left[start + i]! += sample
      this.right[start + i]! += sample
    }
  }

  // A one-pole filter shapes seeded noise, from a dark rumble to a bright hat.
  noise(time: number, duration: number, gain: number, color: number, peak = 0.01, pan = 0) {
    const start = frames(time)
    const length = Math.min(frames(duration), this.left.length - start)
    let low = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      const white = 2 * this.random() - 1
      low += Math.abs(color) * (white - low)
      const env = t < peak ? t / peak : (1 - t) / (1 - peak)
      const sample = gain * env * env * (color < 0 ? white - low : low)
      this.left[start + i]! += sample * (1 - pan)
      this.right[start + i]! += sample * (1 + pan)
    }
  }

  /** Damped stereo reflections followed by a short safety fade at both boundaries. */
  finish(music: boolean): Uint8Array<ArrayBuffer> {
    const { left, right } = this
    const n = left.length
    const tail = frames(music ? 1.6 : 0.025)
    let l = 0
    let r = 0
    for (let i = 0; i < n; i++) {
      l += 0.3 * ((right[i - 3221] ?? 0) - l)
      r += 0.3 * ((left[i - 4129] ?? 0) - r)
      const fade = Math.min(1, i / 100, (n - i - 1) / tail)
      left[i] = (left[i]! + 0.23 * l) * fade
      right[i] = (right[i]! + 0.23 * r) * fade
    }
    const meter = new LoudnessMeter(rate)
    meter.push(left, right)
    // Complete the meter's 400 ms window even for shorter UI sounds.
    if (n < frames(0.4)) {
      const silence = new Float32Array(frames(0.4) - n)
      meter.push(silence, silence)
    }
    const { integrated, peak } = meter.read()
    const gain = 32767 * 10 ** (Math.min((music ? -19 : -21) - integrated, -4 - peak, 18) / 20)
    const bytes = new Uint8Array(44 + n * 4)
    const wav = new DataView(bytes.buffer)
    wav.setUint32(0, 0x52494646) // RIFF
    wav.setUint32(4, bytes.length - 8, true)
    wav.setUint32(8, 0x57415645) // WAVE
    wav.setUint32(12, 0x666d7420) // fmt
    wav.setUint32(16, 16, true)
    wav.setUint16(20, 1, true) // PCM
    wav.setUint16(22, 2, true)
    wav.setUint32(24, rate, true)
    wav.setUint32(28, rate * 4, true)
    wav.setUint16(32, 4, true)
    wav.setUint16(34, 16, true)
    wav.setUint32(36, 0x64617461) // data
    wav.setUint32(40, n * 4, true)
    for (let i = 0; i < n; i++) {
      wav.setInt16(44 + i * 4, Math.round(left[i]! * gain), true)
      wav.setInt16(46 + i * 4, Math.round(right[i]! * gain), true)
    }
    return bytes
  }
}
