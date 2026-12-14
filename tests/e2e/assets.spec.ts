import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from './fixtures'
import { ffmpeg, haveFfmpeg, stubDialogs, track } from './helpers'

test.skip(!haveFfmpeg, 'FFmpeg not fetched')

test('preview, stack, undo, reopen and export a motion background with music', async ({
  app,
  page,
}) => {
  test.setTimeout(150_000)
  await page.getByRole('tab', { name: 'Assets' }).click()
  await page.getByRole('button', { name: 'Motion', exact: true }).click()
  const add = (name: string) => page.getByRole('button', { name: 'Add ' + name + ' at playhead' })
  await add('Dusk Horizon').hover()
  await add('Dusk Horizon').click()
  await expect(track(page, 'V1')).toHaveCount(1)
  await add('Cobalt Sparks').click()
  await expect(track(page, 'V2')).toHaveCount(1)
  await page.getByRole('button', { name: 'Music', exact: true }).click()
  await page.getByRole('checkbox', { name: /Trim and fade/ }).check()
  await page.getByRole('button', { name: 'Preview Amber Window' }).click()
  await expect
    .poll(() =>
      page
        .locator('audio')
        .first()
        .evaluate((el: HTMLAudioElement) => el.currentTime),
    )
    .toBeGreaterThan(0)
  await add('Amber Window').click()
  await expect(track(page, 'A1')).toHaveCount(1)
  await expect(page.getByLabel('Sequence length')).toHaveText('00:00:05:00')
  await page.getByRole('button', { name: 'Sound FX', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Search name, style or BPM' }).fill('soft pop')
  await add('Soft Pop').dragTo(page.getByRole('list', { name: 'Track A1' }), {
    targetPosition: { x: 64, y: 24 },
  })
  await expect(track(page, 'A2')).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(track(page, 'A2')).toHaveCount(0)
  const dir = mkdtempSync(join(tmpdir(), 'lumacut-library-'))
  const file = join(dir, 'Library.lumacut')
  await stubDialogs(app, [file], file)
  await page.keyboard.press('Control+s')
  await expect(page.getByText('Saved Library.lumacut')).toBeVisible()
  await page.keyboard.press('Control+n')
  await expect(track(page, 'A1')).toHaveCount(0)
  await page.keyboard.press('Control+o')
  await expect(track(page, 'A1')).toHaveCount(1)
  const output = join(dir, 'Library.mp4')
  await stubDialogs(app, [], output)
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Export finished' })).toBeVisible({
    timeout: 100000,
  })
  const decode = (...args: string[]) =>
    execFileSync(ffmpeg, ['-v', 'error', '-i', output, ...args, 'pipe:1'])
  const audio = decode('-vn', '-ac', '1', '-ar', '8000', '-f', 's16le')
  for (let second = 0; second < 5; second++) {
    const samples = audio.subarray(second * 16000, (second + 1) * 16000)
    expect(samples.some((_, i) => i % 2 === 0 && Math.abs(samples.readInt16LE(i)) > 100)).toBe(true)
  }
  const video = decode('-an', '-vf', 'fps=1,scale=64:36', '-pix_fmt', 'rgb24', '-f', 'rawvideo')
  const size = 64 * 36 * 3
  expect(video.length).toBe(5 * size)
  expect(video.subarray(0, size).equals(video.subarray(size, 2 * size))).toBe(false)
  expect(video.some((v) => v > 170)).toBe(true)
})

test('library accepts only built-in sound IDs', async ({ page }) => {
  for (const id of ['../escape', 'unknown-sound']) {
    expect(
      await page.evaluate(async (id) => {
        try {
          await window.lumacut.invoke('media:sound', { id })
          return true
        } catch {
          return false
        }
      }, id),
    ).toBe(false)
  }
})
