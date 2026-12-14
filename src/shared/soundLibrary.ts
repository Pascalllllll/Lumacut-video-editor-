import { randomSource, SoundMix, type Voice } from '../audio/soundSynth'

export type LibrarySound = {
  id: string
  title: string
  kind: 'music' | 'sfx'
  style: string
  /** Seconds, including the ending. */
  duration: number
  bpm?: number
}

type Score = {
  bpm: number
  style: string
  key: number
  chords: number[]
  lead: Voice
  kicks: number[]
  hook: number[]
}

const scores = new Map<string, Score>()
const effects = new Map<
  string,
  { duration: number; style: string; play: (mix: SoundMix) => void }
>()

// The key is the MIDI note at degree zero of the major scale. Chords use scale degrees,
// kicks use sixteenths within a bar and hooks use chord tones (-1 means an eighth rest).
function song(
  id: string,
  style: string,
  bpm: number,
  key: number,
  chords: number[],
  lead: Voice,
  kicks: number[],
  hook: number[],
) {
  scores.set(id, { style, bpm, key, chords, lead, kicks, hook })
}

song('amber-window', 'Lo-fi', 82, 41, [3, 2, 1, 4], 'keys', [0, 7, 10], [2, -1, 3, 2, -1, 1, -1, 0])
song(
  'night-market',
  'Lo-fi',
  90,
  38,
  [1, 4, 0, 5],
  'mallet',
  [0, 3, 10, 14],
  [-1, 1, 2, -1, 4, 3, -1, 1],
)
song('sea-glass', 'Ambient', 72, 36, [0, 3, 5, 3], 'mallet', [], [1, -1, -1, 2, -1, 4, -1, -1])
song('first-snow', 'Ambient', 68, 39, [5, 3, 1, 0], 'keys', [], [2, 3, -1, -1, -1, 1, 0, -1])
song(
  'distant-ridge',
  'Cinematic',
  80,
  40,
  [5, 2, 3, 4],
  'reed',
  [0, 10],
  [0, -1, 1, -1, 2, -1, 4, -1],
)
song('aperture', 'Cinematic', 96, 37, [0, 4, 5, 3], 'keys', [0, 6, 12], [1, 2, 1, 2, 3, -1, 4, 2])
song(
  'after-hours',
  'Synthwave',
  106,
  36,
  [5, 3, 0, 4],
  'reed',
  [0, 4, 8, 12],
  [2, -1, 2, 1, 4, -1, 3, 1],
)
song(
  'city-grid',
  'Synthwave',
  112,
  42,
  [1, 5, 4, 0],
  'keys',
  [0, 4, 8, 11, 12],
  [0, 1, 2, 3, -1, 2, 1, -1],
)
song(
  'skyline',
  'House',
  124,
  39,
  [3, 5, 2, 4],
  'mallet',
  [0, 4, 8, 12],
  [-1, 1, 4, -1, 3, -1, 2, 0],
)
song(
  'second-sun',
  'House',
  128,
  41,
  [5, 1, 3, 0],
  'reed',
  [0, 4, 8, 12],
  [1, 1, -1, 4, -1, 3, 2, -1],
)
song(
  'paper-boats',
  'Tropical',
  100,
  38,
  [0, 5, 3, 4],
  'mallet',
  [0, 6, 8, 14],
  [2, 3, -1, 4, 2, -1, 1, 0],
)
song(
  'mango-grove',
  'Tropical',
  108,
  36,
  [3, 0, 4, 5],
  'keys',
  [0, 3, 8, 11],
  [1, -1, 2, 4, -1, 1, 0, 2],
)
song(
  'side-street',
  'Breakbeat',
  136,
  40,
  [1, 0, 5, 4],
  'reed',
  [0, 6, 10],
  [0, 2, -1, 1, -1, 4, 3, 1],
)
song(
  'motion-blur',
  'Breakbeat',
  148,
  37,
  [5, 4, 1, 2],
  'mallet',
  [0, 3, 7, 10],
  [1, -1, 0, 1, 2, 3, -1, 1],
)
song('low-tide', 'Downtempo', 78, 42, [5, 0, 3, 2], 'keys', [0, 7, 11], [1, 2, -1, 4, -1, -1, 2, 1])
song(
  'dust-and-light',
  'Downtempo',
  86,
  40,
  [0, 2, 1, 3],
  'reed',
  [0, 6, 14],
  [-1, 3, 2, -1, 1, -1, 0, 1],
)

// Keep this pool and its order stable when adding songs, so older weekly IDs stay reproducible.
const weeklyPool = [...scores.values()]

function effect(id: string, style: string, duration: number, play: (mix: SoundMix) => void) {
  effects.set(id, { style, duration, play })
}

effect('soft-pop', 'UI', 0.22, (m) => m.sweep(0, 0.14, 470, 1600, 0.3))
effect('bubble-pair', 'UI', 0.45, (m) => {
  m.sweep(0, 0.15, 330, 940, 0.4)
  m.sweep(0.1, 0.22, 490, 1800, 0.35)
})
effect('key-tap', 'UI', 0.16, (m) => {
  m.noise(0, 0.04, 0.27, 0.4)
  m.sweep(0.015, 0.06, 350, 240, 0.14)
})
effect('switch', 'UI', 0.2, (m) => {
  m.noise(0, 0.023, 0.45, -0.35)
  m.noise(0.065, 0.04, 0.4, 0.3)
})
effect('shutter', 'UI', 0.32, (m) => {
  for (const t of [0, 0.034, 0.115]) {
    m.noise(t, 0.076, 0.5, 0.5)
    m.sweep(t, 0.05, 840, 130, 0.13)
  }
})
effect('digital-scan', 'UI', 0.68, (m) => {
  for (let i = 0; i < 8; i++) m.sweep(i * 0.07, 0.04, 580 + 70 * i, 810, 0.2)
})

function chime(id: string, notes: number[], gap: number, voice: Voice) {
  const sustain = voice === 'mallet' ? 0.85 : 1.4
  effect(id, 'Chime', sustain + (notes.length - 1) * gap, (m) => {
    notes.forEach((n, i) => m.note(voice, gap * i, sustain, n, 0.16, 0.22 * Math.sin(i * 3.8)))
  })
}

chime('message', [74, 81], 0.12, 'sine')
chime('complete', [67, 72, 76, 79], 0.095, 'mallet')
chime('save-point', [76, 71, 78], 0.16, 'keys')
chime('starlight', [79, 86, 90, 93, 98], 0.08, 'mallet')
chime('countdown', [69, 69, 69, 81], 1, 'mallet')
chime('sign-off', [76, 74, 69, 64], 0.19, 'keys')

function sweep(id: string, duration: number, color: number, peak: number, reverse = false) {
  effect(id, 'Transition', duration, (m) => {
    const pan = reverse ? -0.8 : 0.8
    m.noise(0, duration * 0.82, 0.8, color, peak, -pan)
    m.noise(duration * 0.18, duration * 0.82, 0.8, color, peak, pan)
  })
}

sweep('wide-sweep', 1.4, 0.08, 0.5)
sweep('quick-swipe', 0.36, 0.19, 0.42, true)
sweep('air-brush', 0.76, -0.18, 0.56)
sweep('deep-rush', 2.5, 0.014, 0.6, true)
effect('lift-off', 'Transition', 3.5, (m) => {
  m.noise(0, 3.45, 0.6, 0.48, 0.96)
  m.sweep(0, 3.2, 100, 810, 0.08, true)
})
effect('tape-stop', 'Transition', 0.89, (m) => {
  for (const hz of [196, 247, 294]) m.sweep(0, 0.81, hz, 38, 0.16)
})

effect('sub-drop', 'Impact', 2.9, (m) => {
  m.sweep(0, 2.65, 74, 26, 0.55)
  m.noise(0, 1.6, 0.45, 0.025)
})
effect('bass-hit', 'Impact', 0.92, (m) => {
  m.sweep(0, 0.86, 90, 32, 0.7)
  m.sweep(0, 0.07, 340, 55, 0.42)
})
effect('metal-strike', 'Impact', 1.7, (m) => {
  m.noise(0, 0.23, 0.2, 0.7)
  for (const n of [56, 68, 75, 81, 89, 91]) m.note('mallet', 0, 1.4, n, 0.08)
})
effect('clap', 'Impact', 0.4, (m) => {
  for (const t of [0, 0.013, 0.026]) m.noise(t, 0.06, 0.4, 0.48)
  m.noise(0.04, 0.21, 0.24, 0.39)
})
effect('shoreline', 'Ambience', 12, (m) => {
  for (let i = 0; i < 4; i++) {
    m.noise(i * 2.3, 5, 0.56, 0.028, 0.34, 0.36)
    m.noise(i * 2.3 + 0.5, 4.6, 0.21, 0.26, 0.4, -0.44)
  }
})
effect('rain-on-glass', 'Ambience', 12, (m) => {
  const random = randomSource(624)
  for (let i = 0; i < 12; i++) {
    m.noise(i * 0.74, 3.7, 0.25, 0.39, 0.57, i % 2 ? 0.72 : -0.72)
  }
  for (let i = 0; i < 800; i++) {
    m.noise(0.4 + random() * 11, 0.08, 0.05 + random() * 0.09, 0.65, 0.06, random() - 0.5)
  }
})

function seed(id: string) {
  let hash = 0x811c9dc5
  for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193)
  return hash
}

function weeklyId(date: Date) {
  const monday = new Date(date)
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
  return 'weekly-' + monday.toISOString().slice(0, 10)
}

// Reconstruct previous weeks directly from their IDs, independent of the current clock.
function scoreFor(id: string): Score | undefined {
  if (!/^weekly-\d{4}-\d{2}-\d{2}$/.test(id)) return scores.get(id)
  const date = new Date(id.slice(7))
  if (!Number.isFinite(date.getTime()) || weeklyId(date) !== id) return
  const random = randomSource(seed(id))
  const choose = () => weeklyPool[Math.floor(random() * weeklyPool.length)]!
  const base = choose()
  const hook = choose().hook.slice()
  if (random() > 0.5) hook.reverse()
  return {
    ...base,
    key: 36 + Math.floor(random() * 8),
    bpm: base.bpm + Math.floor(random() * 11) - 5,
    chords: choose().chords,
    hook,
    lead: choose().lead,
  }
}

export function lookupSound(id: string): LibrarySound | undefined {
  if (typeof id !== 'string' || id.length > 64) return
  const title = id.replace(/-/g, ' ').replace(/\b\w/g, (x) => x.toUpperCase())
  const effect = effects.get(id)
  if (effect) return { id, title, kind: 'sfx', style: effect.style, duration: effect.duration }
  const score = scoreFor(id)
  if (!score) return
  const { style, bpm } = score
  return {
    id,
    title: id.startsWith('weekly-') ? 'Weekly ' + id.slice(7) : title,
    kind: 'music',
    style,
    bpm,
    duration: (16 * 4 * 60) / bpm,
  }
}

export function soundLibrary(date = new Date()): LibrarySound[] {
  const weekly =
    Number.isFinite(date.getTime()) && date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999
      ? [weeklyId(date)]
      : []
  return [...weekly, ...scores.keys(), ...effects.keys()].map((id) => lookupSound(id)!)
}

const major = [0, 2, 4, 5, 7, 9, 11]

function arrange(mix: SoundMix, score: Score, random: () => number) {
  const { bpm, style, key, chords, lead, hook, kicks } = score
  const beat = 60 / bpm
  const swung = style === 'Lo-fi' || style === 'Downtempo'
  const dance = style === 'House' || style === 'Synthwave'
  const airy = !kicks.length || style === 'Cinematic'
  const pitch = (degree: number) => key + major[degree % 7]! + 12 * Math.floor(degree / 7)

  // Two-bar opening, four-bar theme, contrasting bridge, reprise and resolved ending.
  for (let bar = 0; bar < 16; bar++) {
    const opening = bar < 2
    const bridge = bar >= 6 && bar < 10
    const outro = bar >= 14
    const full = bar >= 10 && !outro
    const start = bar * 4 * beat
    const at = (step: number) => start + (step / 4 + (swung && step % 4 === 2 ? 0.07 : 0)) * beat
    const degree = bridge ? [1, 3, 5, 4][bar - 6]! : chords[bar === 15 ? 0 : (bar + 2) % 4]!
    const root = pitch(degree)
    const bass = root >= 43 ? root - 12 : root
    const chord = [0, 2, 4, 6].map((d) => pitch(degree + d) + 12)
    const bed = airy || dance || bridge ? 'pad' : 'keys'
    chord.forEach((note, i) => {
      const pan = i % 2 ? -0.44 : 0.44
      mix.note(bed, start + i * 0.014, 4.25 * beat, note, bed === 'pad' ? 0.062 : 0.102, pan)
      if (swung && !opening && !outro) mix.note('keys', at(10), beat * 1.44, note, 0.058, -pan)
    })

    if (dance && !opening && !outro) {
      for (let i = 0; i < 8; i++) {
        mix.note('bass', at(i * 2), beat * 0.48, bass + (i % 4 === 3 ? 12 : 0), i % 2 ? 0.21 : 0.12)
      }
    } else {
      mix.note('bass', start, (airy || outro ? 4 : 2.25) * beat, bass, opening ? 0.115 : 0.19)
      if (!airy && !outro) mix.note('bass', at(10), beat * 1.5, bass + (bar % 2 ? 7 : 0), 0.16)
    }

    for (let i = 0; i < 8; i++) {
      const tone = bar === 15 && i === 3 ? 0 : hook[bridge ? 7 - i : i]!
      if (tone < 0 || (opening && i % 2) || (outro && i > 3)) continue
      const note = pitch(degree + tone * 2) + 12
      const time = at(i * 2) + random() * 0.012
      const pan = (bar % 2 ? -1 : 1) * 0.17
      const gain = (i % 2 ? 0.122 : 0.158) * (0.93 + 0.14 * random())
      mix.note(bridge ? 'keys' : lead, time, (airy ? 1.9 : 0.95) * beat, note, gain, pan)
      mix.note('sine', time + beat * 0.75, beat, note, gain * 0.19, -pan * 3)
      if (full && i % 2 === 0) mix.note('mallet', time, beat, note + 12, 0.047, -pan)
    }

    if (opening || outro || !kicks.length) continue
    if (bar === 9 || bar === 5) mix.noise(at(10), 1.5 * beat, 0.14, 0.3, 0.94, 0.24)
    for (const step of kicks) {
      if (bar === 6 && step > 0) continue
      mix.sweep(at(step), 0.36, 76, 30, 0.47)
      mix.sweep(at(step), 0.069, 168, 48, 0.175)
    }
    if (airy || bar === 6) continue
    for (const step of swung ? [8] : [4, 12]) {
      mix.noise(at(step), 0.21, 0.29, 0.53)
      mix.sweep(at(step), 0.16, 213, 134, 0.15)
      if (dance) mix.noise(at(step) + 0.021, 0.09, 0.17, 0.64)
    }
    for (let step = 0; step < 16; step += full && !dance ? 1 : 2) {
      const offbeat = step % 4 === 2
      const gain = offbeat ? 0.108 : step % 2 === 1 ? 0.032 : 0.06
      mix.noise(
        at(step),
        offbeat && dance ? 0.165 : 0.062,
        gain,
        -0.65,
        0.02,
        offbeat ? 0.39 : -0.36,
      )
    }
  }
}

/** Synchronous CPU work, intended for a worker. No paths, streams or remote samples. */
export function renderSound(id: string): Uint8Array<ArrayBuffer> {
  const item = lookupSound(id)
  if (!item) throw new Error('Unknown library sound')
  const mix = new SoundMix(item.duration, seed(id))
  if (item.kind === 'music') arrange(mix, scoreFor(id)!, randomSource(seed(id)))
  else effects.get(id)!.play(mix)
  return mix.finish(item.kind === 'music')
}
