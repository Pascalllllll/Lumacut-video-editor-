import { PALETTES, type Motion } from '@engine/motion'

const tau = Math.PI * 2
const { cos, sin } = Math

/** A five-second loop. Coordinates use the shorter edge so circles stay round on vertical video. */
export function paintMotion(
  c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  motion: Motion,
  seconds: number,
  width: number,
  height: number,
) {
  const [night, mid, bright, pale] = PALETTES[motion.palette]
  const t = ((seconds % 5) * tau) / 5
  const unit = Math.min(width, height)
  const w = width / unit
  const h = height / unit
  const disc = (x: number, y: number, r: number, fill: string | CanvasGradient) => {
    c.fillStyle = fill
    c.beginPath()
    c.arc(x, y, r, 0, tau)
    c.fill()
  }
  const glow = (x: number, y: number, r: number, color: string) => {
    const gradient = c.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, color + '00')
    disc(x, y, r, gradient)
  }
  c.clearRect(0, 0, width, height)
  c.save()
  c.scale(unit, unit)
  if (!motion.overlay) {
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, night)
    sky.addColorStop(0.38, mid)
    sky.addColorStop(0.65, bright)
    sky.addColorStop(1, night)
    c.fillStyle = sky
    c.fillRect(0, 0, w, h)
  }
  switch (motion.motif) {
    case 'Horizon': {
      const x = w * 0.62
      const y = h * 0.48 + 0.032 * sin(t)
      glow(x, y, 0.43, bright)
      disc(x, y, 0.157, pale)
      for (let i = 0; i < 6; i++) {
        c.beginPath()
        c.moveTo(0, h)
        for (let j = 0; j <= 110; j++) {
          const u = j / 110
          const phase = u * 9 + i * 3 + sin(t) * 0.18 * i
          c.lineTo(
            w * u,
            h *
              (0.52 +
                i * 0.079 +
                0.052 * sin(phase) +
                0.014 * cos(phase * 3.5) +
                0.006 * sin(phase * 12)),
          )
        }
        c.lineTo(w, h)
        c.globalAlpha = 0.34 + i * 0.13
        c.fillStyle = i < 2 ? mid : night
        c.fill()
      }
      break
    }
    case 'Silk':
      c.fillStyle = night
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 60; i++) {
        const k = i / 60
        const ribbon = c.createLinearGradient(0, 0, w, 0)
        ribbon.addColorStop(0, mid)
        ribbon.addColorStop(0.5 + 0.28 * sin(t + k * 3), i % 10 === 0 ? pale : bright)
        ribbon.addColorStop(1, mid)
        c.strokeStyle = ribbon
        c.globalAlpha = 0.2 + 0.45 * k
        c.lineWidth = 0.002
        c.beginPath()
        c.moveTo(0, h * (0.3 + 0.38 * k + 0.1 * sin(t)))
        c.bezierCurveTo(
          0.42 * w,
          h * (1.3 - k + 0.21 * cos(t)),
          0.63 * w,
          h * (-0.6 + 1.3 * k + 0.3 * sin(t)),
          w,
          h * (0.74 - 0.34 * k),
        )
        c.stroke()
      }
      break
    case 'Orbit':
      c.translate(w * 0.5, h * 0.5)
      c.rotate(-0.35 + 0.09 * sin(t))
      glow(0, 0, 0.49, pale)
      for (let i = 0; i < 9; i++) {
        const a = t + i * 2
        const r = 0.29 + 0.048 * i
        c.strokeStyle = pale
        c.globalAlpha = 0.46
        c.lineWidth = 0.0015
        c.beginPath()
        c.ellipse(0, 0, r, r * 0.54, 0, 0, tau)
        c.stroke()
        c.globalAlpha = 1
        disc(r * cos(a), r * 0.54 * sin(a), i % 2 ? 0.008 : 0.018, pale)
      }
      disc(0, 0, 0.22, night)
      break
    case 'Mesh':
      c.fillStyle = night
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 7; i++) {
        glow(
          (0.5 + 0.48 * cos(t + i * 2.4)) * w,
          (0.5 + 0.45 * sin(t + i * 4)) * h,
          Math.max(w, h) * 0.64,
          [mid, bright, pale][i % 3]!,
        )
      }
      break
    case 'Sparks':
      for (let i = 0; i < 80; i++) {
        const life = (((i * 0.618 + t / tau) % 1) + 1) % 1
        const x = w * ((i * 0.754877666) % 1) + 0.04 * cos(t + i)
        const y = h * (1 - life)
        const r = 0.003 + 0.008 * (0.5 + 0.5 * cos(i * 3))
        c.globalAlpha = sin(life * Math.PI) ** 2
        glow(x, y, r * 4, bright)
        disc(x, y, r * 0.5, pale)
      }
      break
    case 'Prism':
      c.globalAlpha = 0.72
      glow(w * (0.1 + 0.12 * sin(t)), 0.05 * h, 0.78, bright)
      glow(w * (0.85 + 0.12 * cos(t)), h, 0.74, mid)
      c.globalAlpha = 0.35
      for (let i = 0; i < 6; i++) {
        const x = w * (0.13 + (0.73 * i) / 5 + 0.08 * sin(t))
        const y = h * (0.13 + (0.73 * i) / 5 + 0.08 * cos(t))
        c.strokeStyle = i % 2 ? bright : pale
        c.lineWidth = 0.0015
        c.beginPath()
        c.arc(x, y, 0.014 + i * 0.013, 0, tau)
        c.stroke()
      }
  }
  c.restore()
}
