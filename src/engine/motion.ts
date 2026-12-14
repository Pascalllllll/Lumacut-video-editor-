/** The ID, not the display name or the pixels, travels with the project. */
export const PALETTES = {
  Dusk: ['#140c34', '#663287', '#fa6978', '#fff1b8'],
  Lagoon: ['#061d31', '#095a78', '#1fc6ae', '#daffc6'],
  Cobalt: ['#050c28', '#223289', '#5369ff', '#aaf5ff'],
  Saffron: ['#2a1020', '#933347', '#f99440', '#fff4cf'],
} as const
export const MOTIFS = ['Horizon', 'Silk', 'Orbit', 'Mesh', 'Sparks', 'Prism'] as const
export type Motion = {
  id: string
  motif: (typeof MOTIFS)[number]
  palette: keyof typeof PALETTES
  overlay: boolean
}
const palettes = Object.keys(PALETTES) as Motion['palette'][]
export const motions: Motion[] = palettes.flatMap((_, index) =>
  MOTIFS.map((motif, i) => {
    const palette = palettes[(index + i) % palettes.length]!
    return {
      id: (palette + '-' + motif).toLowerCase(),
      motif,
      palette,
      overlay: motif === 'Sparks' || motif === 'Prism',
    }
  }),
)
export const motionById = new Map(motions.map((m) => [m.id, m]))
export const motionName = (motion: Motion) => motion.palette + ' ' + motion.motif
