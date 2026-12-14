import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioLines, LoaderCircle, Music2, Play, Plus, Shapes, Square } from 'lucide-react'
import { libraryPlacement, motionAsset } from '@engine/library'
import { motionById, motionName, motions, type Motion } from '@engine/motion'
import type { MediaAsset } from '@engine/model'
import { soundLibrary, type LibrarySound } from '@shared/soundLibrary'
import { paintMotion } from '../../../render/motion'
import { IconButton } from '../components/IconButton'
import { t } from '../i18n'
import { formatDuration } from '../lib/format'
import { mediaUrl } from '../lib/media-url'
import { useWaveform } from '../lib/media-cache'
import { useEditor } from '../state/editor'
import { notify } from '../state/notices'
import { usePlayhead } from '../state/playhead'
import { selectProject, useProject } from '../state/project'
import library from './Library.module.css'
import styles from './AssetBrowser.module.css'

const categories = { music: Music2, sfx: AudioLines, motion: Shapes }
type Category = keyof typeof categories

export const ASSET_DRAG = 'application/x-lumacut-asset'

export async function dropAsset(
  id: string,
  start: number,
  track: { id: string; kind: 'video' | 'audio' },
  trim: boolean,
) {
  const motion = motionById.get(id)
  if (motion) {
    if (track.kind !== 'video') return notify('error', t('errors.generatorOnAudio'))
    return add(motionAsset(motion), start, false, track.id)
  }
  if (track.kind !== 'audio') return notify('error', t('errors.audioOnVideoTrack'))
  const sound = soundLibrary().find((s) => s.id === id)
  if (sound) await insertSound(sound, start, trim && sound.kind === 'music', track.id)
}

function add(asset: MediaAsset, start: number, trim = false, preferredTrackId?: string) {
  const state = useProject.getState()
  const { command, clip, track, silenced } = libraryPlacement(
    selectProject(state),
    asset,
    start,
    trim,
    preferredTrackId,
  )
  if (state.dispatch(command)) {
    state.select([clip.id])
    useEditor.setState({ viewer: 'timeline' })
    notify(
      'info',
      t(silenced ? 'assets.solo' : 'assets.added', { name: asset.name, track: track.name }),
    )
  }
}

function MotionCard({ motion }: { motion: Motion }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [animate, setAnimate] = useState(false)
  useEffect(() => {
    const canvas = ref.current!
    const c = canvas.getContext('2d')
    if (!c) return
    let frame = 0
    const start = performance.now()
    const moving = animate && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const draw = (now: number) => {
      paintMotion(c, motion, (now - start) / 1000, canvas.width, canvas.height)
      if (moving) frame = requestAnimationFrame(draw)
    }
    draw(start)
    return () => cancelAnimationFrame(frame)
  }, [motion, animate])
  const name = motionName(motion)
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(ASSET_DRAG, motion.id)
        e.dataTransfer.effectAllowed = 'copy'
      }}
      className={styles.motion}
      aria-label={t('assets.add', { name })}
      onPointerEnter={() => setAnimate(true)}
      onPointerLeave={() => setAnimate(false)}
      onFocus={() => setAnimate(true)}
      onBlur={() => setAnimate(false)}
      onClick={() => add(motionAsset(motion), usePlayhead.getState().frame)}
    >
      <canvas width="320" height="180" ref={ref} />
      <span>
        {name} <Plus size={13} />
      </span>
    </button>
  )
}

function failure(error: unknown) {
  notify(
    'error',
    t('assets.failed', { reason: error instanceof Error ? error.message : String(error) }),
  )
}

function Preview({ id, stop }: { id: string; stop: () => void }) {
  const ref = useRef<HTMLAudioElement>(null)
  const [asset, setAsset] = useState<MediaAsset>()
  const [position, setPosition] = useState(0)
  const wave = useWaveform(asset)
  useEffect(() => {
    let live = true
    const player = ref.current!
    void window.lumacut
      .invoke('media:sound', { id })
      .then(async (sound) => {
        if (!live) return
        setAsset(sound)
        player.src = mediaUrl(sound.path)
        await player.play()
      })
      .catch((error) => {
        if (live) {
          stop()
          failure(error)
        }
      })
    return () => {
      live = false
      player.pause()
      player.removeAttribute('src')
      player.load()
    }
  }, [id, stop])
  const duration = asset?.duration || 1
  return (
    <div className={styles.preview}>
      <audio
        ref={ref}
        onEnded={stop}
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
      />
      {wave ? (
        <svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden>
          {Array.from({ length: 100 }, (_, i) => {
            const peaks = wave.peaks
            const from = Math.floor((i * peaks.length) / 100)
            const height =
              1 +
              (Math.max(0, ...peaks.subarray(from, Math.ceil(((i + 1) * peaks.length) / 100))) *
                19) /
                255
            return (
              <rect
                key={i}
                x={i}
                y={10 - height / 2}
                width={0.72}
                height={height}
                fill={
                  i < (position / duration) * 100 ? 'var(--accent-text)' : 'var(--text-secondary)'
                }
              />
            )
          })}
        </svg>
      ) : null}
      <input
        onDragStart={(e) => e.preventDefault()}
        type="range"
        min={0}
        max={duration}
        step={0.01}
        value={position}
        aria-label={t('assets.seek')}
        disabled={!asset}
        onChange={(e) => {
          ref.current!.currentTime = e.target.valueAsNumber
          setPosition(e.target.valueAsNumber)
        }}
      />
    </div>
  )
}

async function insertSound(sound: LibrarySound, start: number, trim: boolean, trackId?: string) {
  const before = selectProject(useProject.getState())

  try {
    const asset = await window.lumacut.invoke('media:sound', { id: sound.id })
    if (before !== selectProject(useProject.getState())) {
      notify('info', t('assets.changed'))
      return
    }
    add(asset, start, trim, trackId)
  } catch (error) {
    failure(error)
  }
}
// The setter lives in the browser so only one sound can play at a time.
function SoundList({ items, trim }: { items: LibrarySound[]; trim: boolean }) {
  const [playing, setPlaying] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const stop = useCallback(() => setPlaying(null), [])
  async function insert(sound: LibrarySound) {
    setBusy(sound.id)
    stop()
    await insertSound(sound, usePlayhead.getState().frame, trim)
    setBusy(null)
  }
  return (
    <ul className={styles.sounds}>
      {items.map((sound) => {
        const active = playing === sound.id
        const name = sound.title
        return (
          <li
            key={sound.id}
            data-active={active}
            draggable
            onDragStart={(e) => {
              stop()
              e.dataTransfer.setData(ASSET_DRAG, sound.id)
              if (trim) e.dataTransfer.setData(ASSET_DRAG + '-trim', '1')
              e.dataTransfer.effectAllowed = 'copy'
            }}
          >
            <IconButton
              className={styles.play}
              label={t(active ? 'assets.stop' : 'assets.preview', { name })}
              onClick={() => setPlaying(active ? null : sound.id)}
            >
              {active ? (
                <Square size={12} fill="currentColor" />
              ) : (
                <Play size={13} fill="currentColor" />
              )}
            </IconButton>
            <div className={styles.meta}>
              <strong title={name}>{name}</strong>
              <span>
                {sound.style}
                {sound.bpm ? ' · ' + sound.bpm + ' BPM' : ''}
              </span>
            </div>
            <span className="tabular">
              {sound.duration < 10
                ? sound.duration.toFixed(1) + 's'
                : formatDuration(sound.duration)}
            </span>
            <IconButton
              className={styles.add}
              label={t('assets.add', { name })}
              disabled={busy !== null}
              onClick={() => void insert(sound)}
            >
              {busy === sound.id ? <LoaderCircle size={15} /> : <Plus size={16} />}
            </IconButton>
            {active ? <Preview id={sound.id} stop={stop} /> : null}
          </li>
        )
      })}
    </ul>
  )
}

export function AssetBrowser() {
  const [category, setCategory] = useState<Category>('music')
  const [query, setQuery] = useState('')
  const [trim, setTrim] = useState(false)
  const [sounds, setSounds] = useState(() => soundLibrary())
  useEffect(() => {
    const timer = setInterval(() => setSounds(soundLibrary()), 60000)
    return () => clearInterval(timer)
  }, [])
  const terms = query.toLowerCase().trim().split(/\s+/)
  const match = (value: string) => terms.every((word) => value.toLowerCase().includes(word))
  const audio = sounds.filter(
    (s) => s.kind === category && match([s.title, s.style, s.bpm, s.bpm ? 'BPM' : ''].join(' ')),
  )
  const art = motions.filter((m) =>
    match(motionName(m) + ' ' + t(m.overlay ? 'assets.overlay' : 'assets.background')),
  )
  const search = t(category === 'motion' ? 'assets.searchMotion' : 'assets.search')
  return (
    <div className={styles.assets}>
      <div className={styles.controls}>
        <div className={styles.categories}>
          {(Object.keys(categories) as Category[]).map((key) => {
            const Icon = categories[key]
            return (
              <button
                key={key}
                type="button"
                aria-pressed={category === key}
                onClick={() => {
                  setCategory(key)
                  setQuery('')
                }}
              >
                <Icon size={14} />
                {t(`assets.${key}`)}
              </button>
            )
          })}
        </div>
        <input
          className={library.search}
          type="search"
          placeholder={search}
          aria-label={search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {category === 'music' ? (
          <label title={t('assets.trimHint')}>
            <input type="checkbox" checked={trim} onChange={(e) => setTrim(e.target.checked)} />
            {t('assets.trim')}
          </label>
        ) : null}
      </div>
      {category === 'motion' ? (
        <>
          <p className={library.hint}>{t('assets.motionHint')}</p>
          {[false, true].map((overlay) => {
            const group = art.filter((m) => m.overlay === overlay)
            return group.length ? (
              <div key={String(overlay)}>
                <h3 className={library.group}>
                  {t(overlay ? 'assets.overlay' : 'assets.background')}
                </h3>
                <div className={styles.art}>
                  {group.map((m) => (
                    <MotionCard key={m.id} motion={m} />
                  ))}
                </div>
              </div>
            ) : null
          })}
        </>
      ) : (
        <>
          {category === 'music' && !query ? (
            <p className={styles.weekly}>{t('assets.weekly')}</p>
          ) : null}
          <SoundList key={category + query} items={audio} trim={category === 'music' && trim} />
        </>
      )}
      {!(category === 'motion' ? art : audio).length ? (
        <p className={library.hint}>{t('media.noMatch', { query })}</p>
      ) : null}
    </div>
  )
}
