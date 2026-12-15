/** How far each painted-mat layer leans, as a share of the nearest layer's lean: closer to the viewer moves more. The
 *  background stays with the cards, the foreground moves most, and the layers between step evenly between the two. */
export const LAYER_DEPTH = { back: 0, far: 1 / 3, middle: 2 / 3, front: 1 } as const

/** The nearest layer's lean never passes this share of the mat (per unit of parallax strength); every layer is
 *  drawn this much larger than the mat on each side, so a lean never shows an edge. */
export const MAX_LEAN = 0.04

/** How fast the lean builds as the mat moves off the screen's center: the back layer starts at this share of the
 *  distance, then eases off smoothly toward MAX_LEAN (for the front layer). */
const RATE = 0.1

/** One layer's lean, in mat pixels. `offCenter` is where the mat's center sits relative to the screen's center (mat
 *  pixels). The lean goes with it — pan the camera left (the mat moves right) and the nearer layers move further right
 *  than the cards, so the foreground sweeps past fastest — and every layer uses the same eased curve, scaled only by its depth,
 *  so the layers always keep the same order and the same ratio of speeds; nothing stops dead at a limit. */
export function parallaxLean(offCenter: { x: number; y: number }, size: { width: number; height: number }, parallax: number, depth: number) {
  if (parallax <= 0 || depth <= 0) return { x: 0, y: 0 }
  const reachX = size.width * MAX_LEAN * parallax
  const reachY = size.height * MAX_LEAN * parallax
  const ease = (off: number, reach: number) => reach * Math.tanh((off * RATE * parallax) / reach)
  return { x: ease(offCenter.x, reachX) * depth, y: ease(offCenter.y, reachY) * depth }
}
