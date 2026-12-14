import { describe, expect, it } from 'vitest'
import { lookupSound, renderSound, soundLibrary } from '@shared/soundLibrary'

const catalog = soundLibrary(new Date('2026-12-14T00:00:00Z'))

describe('offline sound library', () => {
  it('offers unique, filename-safe IDs and distinct musical styles', () => {
    const ids = new Set(catalog.map((item) => item.id))
    expect(ids.size).toBe(catalog.length)
    for (const item of catalog) {
      expect(item.id).toMatch(/^[a-z0-9-]+$/)
      expect(lookupSound(item.id)).toEqual(item)
      if (item.kind === 'music') expect((item.duration * item.bpm!) / 60).toBeCloseTo(64)
    }
    expect(
      new Set(catalog.filter((item) => item.kind === 'music').map((item) => item.style)).size,
    ).toBeGreaterThanOrEqual(8)
    expect(catalog.filter((item) => item.kind === 'sfx').length).toBeGreaterThanOrEqual(24)
  })

  it('rotates one track on Monday UTC and preserves historical IDs', () => {
    const sunday = soundLibrary(new Date('2026-12-21T06:59:59+07:00'))
    const monday = soundLibrary(new Date('2026-12-21T07:00:00+07:00'))
    expect(sunday).toEqual(catalog)
    expect(monday[0]!.id).toBe('weekly-2026-12-21')
    expect(monday.slice(1)).toEqual(catalog.slice(1))
    const id = 'weekly-2026-12-14'
    expect(lookupSound(id)).toEqual(catalog[0])
    const first = Buffer.from(renderSound(id))
    expect(first.equals(renderSound(id))).toBe(true)
    expect(first.equals(renderSound(monday[0]!.id))).toBe(false)
  })

  it('rejects names outside the registry, including invalid dates and non-Mondays', () => {
    for (const id of [
      '../soft-pop',
      'unknown',
      'toString',
      'weekly-2026-12-15',
      'weekly-2026-11-31',
      'weekly-2026-13-01',
    ]) {
      expect(lookupSound(id)).toBeUndefined()
      expect(() => renderSound(id)).toThrow('Unknown library sound')
    }
  })

  it.each(catalog)(
    'renders $id as audible stereo PCM with headroom and faded boundaries',
    (item) => {
      const data = Buffer.from(renderSound(item.id).buffer)
      expect(data.toString('ascii', 0, 4)).toBe('RIFF')
      expect(data.readUInt32LE(4)).toBe(data.length - 8)
      expect(data.toString('ascii', 8, 16)).toBe('WAVEfmt ')
      expect(data.readUInt16LE(20)).toBe(1)
      expect(data.readUInt16LE(22)).toBe(2)
      expect(data.readUInt32LE(24)).toBe(48000)
      expect(data.readUInt16LE(34)).toBe(16)
      expect(data.toString('ascii', 36, 40)).toBe('data')
      expect(data.readUInt32LE(40)).toBe(data.length - 44)
      expect(data.length).toBe(44 + 4 * Math.round(48000 * item.duration))
      expect(data.readInt32LE(44)).toBe(0)
      expect(data.readInt32LE(data.length - 4)).toBe(0)
      let left = 0
      let right = 0
      let silence = 0
      let longestSilence = 0
      for (let i = 44; i < data.length; i += 4) {
        const l = Math.abs(data.readInt16LE(i))
        const r = Math.abs(data.readInt16LE(i + 2))
        left = Math.max(left, l)
        right = Math.max(right, r)
        silence = l === 0 && r === 0 ? silence + 1 : 0
        longestSilence = Math.max(longestSilence, silence)
      }
      if (item.kind === 'music') expect(longestSilence).toBeLessThan(48000 / 4)
      expect(Math.min(left, right)).toBeGreaterThan(2000)
      expect(Math.max(left, right)).toBeLessThan(21000)
    },
  )
})
