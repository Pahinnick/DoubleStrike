/** The five colors a painted playmat can light up for, WUBRG. Colorless lights nothing. */
export const GLOW_COLORS = ['W', 'U', 'B', 'R', 'G'] as const
export type GlowColor = (typeof GLOW_COLORS)[number]

/** The light each color throws across the mat — brighter and warmer than the color itself. */
export const GLOW_RGB: Record<GlowColor, string> = {
  W: '255, 236, 170',
  U: '110, 190, 255',
  B: '190, 130, 255',
  R: '255, 120, 60',
  G: '130, 230, 120',
}

/** Per-color counts (floating mana, or lands that can make each color) as a comparable string. */
export const colorSig = (counts: Partial<Record<string, number>> | undefined) => GLOW_COLORS.map((c) => counts?.[c] ?? 0).join(',')

/** The colors whose count went up between two signatures (see colorSig): those light up. */
export function colorsThatRose(prevSig: string, nextSig: string): GlowColor[] {
  const prev = prevSig.split(',').map(Number)
  const next = nextSig.split(',').map(Number)
  return GLOW_COLORS.filter((_, i) => (next[i] ?? 0) > (prev[i] ?? 0))
}

/** Card positions as a comparable string: rounded centers, sorted, tapping ignored. */
export const pointSig = (points: { x: number; y: number }[]) =>
  points
    .map((p) => `${Math.round(p.x)}:${Math.round(p.y)}`)
    .sort()
    .join(',')

/** Card positions in `nextSig` that weren't in `prevSig` (see pointSig): where a card was just
 *  played or put down. Two cards on one spot count as two, so a second one landing there counts. */
export function pointsThatLanded(prevSig: string, nextSig: string): { x: number; y: number }[] {
  const before = new Map<string, number>()
  for (const k of prevSig ? prevSig.split(',') : []) before.set(k, (before.get(k) ?? 0) + 1)
  const landed: { x: number; y: number }[] = []
  for (const k of nextSig ? nextSig.split(',') : []) {
    const left = before.get(k) ?? 0
    if (left > 0) before.set(k, left - 1)
    else {
      const [x, y] = k.split(':').map(Number)
      landed.push({ x, y })
    }
  }
  return landed
}
