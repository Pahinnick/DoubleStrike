import type { CardSnapshot } from '../storage/cardCache'
import { WUBRG, type Color } from './colors'

/** What the battlefield "art chip" style (Settings → Playtest → Art chips) draws for one card,
 *  besides its art: the frame color(s), a one-word type, the mana cost in the corner, and P/T. */
export type ChipInfo = {
  /** WUBRG-ordered colors for the frame; empty means colorless (the frame falls back to grey). */
  frame: Color[]
  /** The card's main type in one word, e.g. 'Creature', 'Land', 'Artifact'. Empty if none matched. */
  typeWord: string
  /** The showing face's mana cost as symbols, e.g. ['2', 'R', 'R'] or ['R/G'] — empty for lands
   *  and for back faces, which have no cost. Drawn in the chip's top-right corner. */
  cost: string[]
  /** Printed power/toughness plus any P/T counter piles, when the card has P/T at all. */
  pt?: { power: string; toughness: string }
}

// Checked in this order, so an artifact creature reads 'Creature' and an artifact land 'Land'.
const TYPE_ORDER = ['Creature', 'Planeswalker', 'Battle', 'Land', 'Artifact', 'Enchantment', 'Instant', 'Sorcery'] as const

const toWubrg = (xs: readonly string[] | undefined): Color[] => WUBRG.filter((c) => xs?.includes(c))

const INTEGER = /^-?\d+$/

function addPt(base: string, delta: number): string {
  return INTEGER.test(base) ? String(Number(base) + delta) : base
}

export function chipInfo(
  snapshot: CardSnapshot,
  face: 'front' | 'back' = 'front',
  ptCounters: readonly { power: number; toughness: number }[] = [],
): ChipInfo {
  const faces = snapshot.card_faces
  const faceData = faces && faces.length > 1 ? faces[face === 'back' ? 1 : 0] : undefined
  // A double-faced card's top-level type_line is "Front // Back" — use just the showing face's.
  const typeLine = faceData?.type_line ?? snapshot.type_line ?? ''
  const mainTypes = typeLine.split('—')[0]
  const typeWord = TYPE_ORDER.find((t) => mainTypes.includes(t)) ?? ''
  const isLand = typeWord === 'Land'

  let frame = toWubrg(faceData?.colors ?? snapshot.colors)
  // Lands have no color of their own — frame them by what they tap for, the way a Forest reads green.
  if (frame.length === 0 && isLand) frame = toWubrg(snapshot.produced_mana)

  // snapshot.mana_cost is already the front face's cost for a double-faced card (see toSnapshot).
  const manaCost = face === 'back' ? (faceData?.mana_cost ?? '') : snapshot.mana_cost
  const cost = [...(manaCost ?? '').matchAll(/\{([^}]+)\}/g)].map((m) => m[1])

  const power = face === 'back' ? faceData?.power : (faceData?.power ?? snapshot.power)
  const toughness = face === 'back' ? faceData?.toughness : (faceData?.toughness ?? snapshot.toughness)
  let pt: ChipInfo['pt']
  if (power !== undefined && toughness !== undefined) {
    const dp = ptCounters.reduce((sum, pile) => sum + pile.power, 0)
    const dt = ptCounters.reduce((sum, pile) => sum + pile.toughness, 0)
    pt = { power: addPt(power, dp), toughness: addPt(toughness, dt) }
  }

  return { frame, typeWord, cost, pt }
}
