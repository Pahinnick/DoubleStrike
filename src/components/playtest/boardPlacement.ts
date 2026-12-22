/**
 * Where a card lands on a battlefield: snapping beside its neighbours, dropping onto a card to
 * attach to it, and the row lands are played into. Pure geometry in one quadrant's own coordinates
 * (top-left corners, 0..canvas), so it can be tested without a table.
 */
export type Spot = { x: number; y: number }
export type Size = { w: number; h: number }

/** Space left between two cards that snapped together. */
export const SNAP_GAP = 8
/** How close an edge must come before it snaps, on either side of the snapped spot. */
export const SNAP_RANGE = 20

const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max)

/** Whether a card here would mostly cover one there. */
function covers(a: Spot, b: Spot, card: Size): boolean {
  return Math.abs(a.x - b.x) < card.w / 2 && Math.abs(a.y - b.y) < card.h / 2
}

/** `spot`, or the nearest place squarely beside, above or below a card in `others` when an edge has
 *  come within SNAP_RANGE of it. A place off the mat or already covered is never offered. */
export function snapToNeighbours(spot: Spot, others: readonly Spot[], card: Size, canvas: Size): Spot {
  let best: Spot | null = null
  let bestDistance = Infinity
  for (const o of others) {
    const beside = Math.abs(spot.y - o.y) <= card.h * 0.35
    const stacked = Math.abs(spot.x - o.x) <= card.w * 0.35
    const candidates: { at: Spot; near: boolean }[] = [
      { at: { x: o.x + card.w + SNAP_GAP, y: o.y }, near: beside },
      { at: { x: o.x - card.w - SNAP_GAP, y: o.y }, near: beside },
      { at: { x: o.x, y: o.y + card.h + SNAP_GAP }, near: stacked },
      { at: { x: o.x, y: o.y - card.h - SNAP_GAP }, near: stacked },
    ]
    candidates.forEach(({ at, near }, i) => {
      if (!near || Math.abs(i < 2 ? spot.x - at.x : spot.y - at.y) > SNAP_RANGE) return
      if (at.x < 0 || at.y < 0 || at.x > canvas.w - card.w || at.y > canvas.h - card.h) return
      if (others.some((other) => covers(at, other, card))) return
      const distance = Math.hypot(spot.x - at.x, spot.y - at.y)
      if (distance < bestDistance) {
        best = at
        bestDistance = distance
      }
    })
  }
  return best ?? spot
}

/** The topmost card under a point (cards later in the list are drawn on top). */
export function cardUnder<T extends Spot>(point: Spot, cards: readonly T[], card: Size): T | undefined {
  return [...cards].reverse().find((c) => point.x >= c.x && point.x <= c.x + card.w && point.y >= c.y && point.y <= c.y + card.h)
}

/** The next free place in the land row: along the bottom of the mat from the left, side by side,
 *  starting another row above once one is full. `flipped` is for a player whose view of the table is
 *  turned round, so the row is at the bottom left as they see it. Null when there's no room. */
export function landSpot(taken: readonly Spot[], card: Size, canvas: Size, flipped = false): Spot | null {
  const margin = 12
  const columns = Math.max(1, Math.floor((canvas.w - margin * 2 + SNAP_GAP) / (card.w + SNAP_GAP)))
  for (let row = 0; ; row++) {
    const y = canvas.h - margin - card.h - row * (card.h + SNAP_GAP)
    if (y < 0) return null
    for (let col = 0; col < columns; col++) {
      const x = margin + col * (card.w + SNAP_GAP)
      const spot = flipped ? { x: canvas.w - card.w - x, y: canvas.h - card.h - y } : { x, y }
      if (!taken.some((t) => covers(spot, t, card))) return spot
    }
  }
}

/** Where a card goes when it's taken off the one it was attached to: the first clear place beside
 *  it, or a small step away if every side is busy. */
export function detachedSpot(host: Spot, taken: readonly Spot[], card: Size, canvas: Size): Spot {
  const step = card.w + SNAP_GAP
  for (const dx of [step, -step, step * 2, -step * 2]) {
    const at = { x: host.x + dx, y: host.y }
    if (at.x >= 0 && at.x <= canvas.w - card.w && !taken.some((t) => covers(at, t, card))) return at
  }
  return { x: clamp(host.x + 24, canvas.w - card.w), y: clamp(host.y + 24, canvas.h - card.h) }
}

/** Whether dropping this card on another attaches it: Equipment, Auras, and artifacts and
 *  enchantments that aren't also something that stands on its own. */
export function attachesWhenDropped(typeLine: string): boolean {
  if (/\b(Equipment|Aura|Fortification)\b/.test(typeLine)) return true
  if (!/\b(Artifact|Enchantment)\b/.test(typeLine)) return false
  return !/\b(Creature|Land|Planeswalker|Battle|Vehicle|Saga)\b/.test(typeLine)
}
