import { WUBRG, type Color } from '../utils/colors'
import { MAX_TURN, HIGH_CONFIDENCE_THRESHOLD, sourceRequirements, type CastabilityResult } from './castability'
import { pipShapeKey, totalManaValue, type PipRequirement } from './manaCost'
import type { LandSource } from './manaSources'

/** A mana rock or dork: what it costs to cast and what it taps for. Rocks and dorks are treated
 *  alike (both tap from the turn after they're cast), so whether it's a creature doesn't matter. */
export type RampPiece = { quantity: number; cost: PipRequirement; colors: Color[] }

export type CastSimulationOptions = { games?: number; seed?: number }

const DEFAULT_GAMES = 2000
const DEFAULT_SEED = 0x5eed

/**
 * Average castable turn, by playing out goldfish games instead of asking "how many mana sources
 * are among the cards seen by turn N" — the old model's question, which let a hand of five lands
 * cast a five-drop on turn 1 (one land per turn was never enforced), and counted every rock and
 * dork as mana the moment it was drawn, before anyone paid for it. Together those put a Signet
 * at "turn 1.1".
 *
 * Each game, on the play with Commander's free mulligan of a 0–1 or 6–7 land hand:
 * - one land a turn: for the castable check, whichever land in hand the card needs; the land then
 *   kept for later turns is the one adding the most colors you don't have yet;
 * - mana available on a turn = lands in play + ramp cast on an earlier turn (rocks and dorks alike,
 *   since a rock cast this turn spent that mana already, and a dork is summoning sick);
 * - after checking what's castable, spare mana goes on ramp in hand, cheapest first — what a
 *   goldfish does, and the only spending this models;
 * - every source makes one mana of its colors (a Sol Ring's second mana isn't counted).
 *
 * A cost is castable on a turn when there's enough mana in total and every group of its colored
 * pips has enough sources able to pay it (Hall's condition — exact for "each source pays one pip").
 * The result has the same shape as castability.ts's analytic one, and the same "10+" rule: a card
 * castable by turn 10 in fewer than 90% of games gets no average. Games use a fixed seed, so the
 * numbers don't shift every time the panel re-renders.
 */
export function simulateCastability(
  pipRequirements: PipRequirement[],
  lands: LandSource[],
  ramp: RampPiece[],
  deckSize: number,
  options: CastSimulationOptions = {},
): Map<string, CastabilityResult> {
  const games = options.games ?? DEFAULT_GAMES
  const random = mulberry32(options.seed ?? DEFAULT_SEED)

  const shapes = new Map<string, Shape>()
  for (const req of pipRequirements) {
    const key = pipShapeKey(req)
    if (!shapes.has(key)) shapes.set(key, toShape(req))
  }
  const shapeList = [...shapes.values()]
  const rampShapes = ramp.map((piece) => toShape(piece.cost))

  // The library as card codes: a land's color mask (≥ 0), a ramp piece as -(index + 2), a spell as -1.
  const cards: number[] = []
  for (const land of lands) for (let i = 0; i < land.quantity; i++) cards.push(colorMask(land.colors))
  ramp.forEach((piece, index) => {
    for (let i = 0; i < piece.quantity; i++) cards.push(-(index + 2))
  })
  while (cards.length < deckSize) cards.push(-1)

  const castableBy = shapeList.map(() => new Array<number>(MAX_TURN).fill(0))
  const firstTurn = new Array<number>(shapeList.length)

  for (let game = 0; game < games; game++) {
    let library = shuffled(cards, random)
    let hand = library.slice(0, 7)
    const landsInHand = hand.filter((c) => c >= 0).length
    if (landsInHand < 2 || landsInHand > 5) {
      library = shuffled(cards, random)
      hand = library.slice(0, 7)
    }
    let next = 7

    const sources: number[] = [] // color masks of everything that can tap for mana this turn
    let rampComingOnline: number[] = []
    firstTurn.fill(0)

    for (let turn = 1; turn <= MAX_TURN; turn++) {
      if (turn > 1 && next < library.length) hand.push(library[next++])
      sources.push(...rampComingOnline)
      rampComingOnline = []

      // A card counts as castable this turn if any land in hand would make it so: you'd play the
      // land the card needs. The land actually kept for later turns is the one adding most colors.
      const landOptions = [...new Set(hand.filter((card) => card >= 0))].map((land) => sourcesByColorSet([...sources, land]))
      const withoutLand = sourcesByColorSet(sources)
      shapeList.forEach((shape, i) => {
        if (firstTurn[i] !== 0) return
        if (canPay(shape, sources.length, withoutLand) || landOptions.some((anyOf) => canPay(shape, sources.length + 1, anyOf))) firstTurn[i] = turn
      })

      const landIndex = pickLand(hand, sources)
      if (landIndex !== -1) sources.push(hand.splice(landIndex, 1)[0])
      const anyOf = sourcesByColorSet(sources)

      // Spend what's left on ramp, cheapest first. Mana spent this way isn't tracked per color;
      // each piece just has to be payable from the full pool on its own.
      let manaLeft = sources.length
      const rampInHand = hand
        .map((card, handIndex) => ({ card, handIndex }))
        .filter(({ card }) => card <= -2)
        .sort((a, b) => rampShapes[-a.card - 2].total - rampShapes[-b.card - 2].total)
      const cast: number[] = []
      for (const { card, handIndex } of rampInHand) {
        const shape = rampShapes[-card - 2]
        if (shape.total > manaLeft || !canPay(shape, sources.length, anyOf)) continue
        manaLeft -= shape.total
        rampComingOnline.push(colorMask(ramp[-card - 2].colors))
        cast.push(handIndex)
      }
      for (const handIndex of cast.sort((a, b) => b - a)) hand.splice(handIndex, 1)
    }

    firstTurn.forEach((turn, i) => {
      if (turn === 0) return
      for (let t = turn; t <= MAX_TURN; t++) castableBy[i][t - 1]++
    })
  }

  const results = new Map<string, CastabilityResult>()
  ;[...shapes.keys()].forEach((key, i) => {
    const probByTurn = castableBy[i].map((count) => count / games)
    if (probByTurn[MAX_TURN - 1] < HIGH_CONFIDENCE_THRESHOLD) {
      results.set(key, { probByTurn, expectedTurn: null })
      return
    }
    let expectedTurn = 1
    for (let turn = 1; turn < MAX_TURN; turn++) expectedTurn += 1 - probByTurn[turn - 1]
    results.set(key, { probByTurn, expectedTurn })
  })
  return results
}

/** A cost precomputed for fast checks: its total, and for every group of its colored demands the
 *  color mask that can pay toward the group and how much the group needs. */
type Shape = { total: number; groups: { mask: number; needed: number }[] }

function toShape(req: PipRequirement): Shape {
  const requirements = sourceRequirements(req)
  const groups: Shape['groups'] = []
  for (let subset = 1; subset < 1 << requirements.length; subset++) {
    let mask = 0
    let needed = 0
    requirements.forEach((requirement, i) => {
      if (!(subset & (1 << i))) return
      mask |= colorMask(requirement.options)
      needed += requirement.count
    })
    groups.push({ mask, needed })
  }
  return { total: totalManaValue(req), groups }
}

function canPay(shape: Shape, totalSources: number, anyOf: number[]): boolean {
  if (shape.total > totalSources) return false
  return shape.groups.every((group) => anyOf[group.mask] >= group.needed)
}

/** For each of the 32 color sets, how many sources make at least one color in it. */
function sourcesByColorSet(sources: number[]): number[] {
  const counts = new Array<number>(32).fill(0)
  for (let set = 1; set < 32; set++) {
    for (const source of sources) if (source & set) counts[set]++
  }
  return counts
}

/** The land in hand that adds the most colors not already available, or -1 with no land. */
function pickLand(hand: number[], sources: number[]): number {
  const have = sources.reduce((mask, source) => mask | source, 0)
  let best = -1
  let bestNew = -1
  hand.forEach((card, i) => {
    if (card < 0) return
    const added = bitCount(card & ~have)
    if (added > bestNew) {
      best = i
      bestNew = added
    }
  })
  return best
}

function colorMask(colors: readonly string[]): number {
  return WUBRG.reduce((mask, color, i) => (colors.includes(color) ? mask | (1 << i) : mask), 0)
}

function bitCount(n: number): number {
  let count = 0
  for (let x = n; x; x &= x - 1) count++
  return count
}

function shuffled(cards: number[], random: () => number): number[] {
  const copy = [...cards]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Small seeded PRNG, so a deck's numbers are the same on every render. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
