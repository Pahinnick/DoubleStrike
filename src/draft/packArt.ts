/**
 * The creatures on a pack's wrapper. The host works out a list of candidates once per draft (it's
 * the only one with the whole set or cube loaded) and shares it in the draft's config; each player's
 * app then draws its own mix from that list, so the wrappers differ between packs, between players
 * and from one draft to the next.
 */
import creaturesJson from './data/packCreatures.json'
import { shuffle } from '../state/gameReducer'

/** Well-known creatures per set code, hand-picked — see data/README.md. */
const SET_CREATURES = creaturesJson as Record<string, string[]>

/** How many candidates the host shares. Plenty for a fresh mix every time, few enough to load. */
const MAX_CANDIDATES = 12
/** Below this a set's own list can't fill three different wrappers plus a spare. */
const MIN_CANDIDATES = 4

/** The card data this needs — satisfied by ScryfallCard. */
export type WrapperSourceCard = {
  id: string
  name: string
  type_line?: string
  rarity?: string
  edhrec_rank?: number
  set?: string
}

const frontName = (name: string) => name.split(' // ')[0].toLowerCase()
const isCreature = (card: WrapperSourceCard) => (card.type_line ?? '').split(' // ')[0].includes('Creature')
const RARITY_SCORE: Record<string, number> = { mythic: 3, rare: 2, uncommon: 1 }

/** Best known first: legendary creatures, then higher rarities, then whatever people play most. */
function byFame(a: WrapperSourceCard, b: WrapperSourceCard): number {
  const score = (c: WrapperSourceCard) => ((c.type_line ?? '').includes('Legendary') ? 10 : 0) + (RARITY_SCORE[c.rarity ?? ''] ?? 0)
  return score(b) - score(a) || (a.edhrec_rank ?? Infinity) - (b.edhrec_rank ?? Infinity) || a.name.localeCompare(b.name)
}

function uniqueByName(cards: readonly WrapperSourceCard[]): WrapperSourceCard[] {
  const seen = new Set<string>()
  return cards.filter((card) => {
    const key = frontName(card.name)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Candidates for a set's wrappers: its hand-picked creatures, topped up (or, for a set without a
 *  list, filled) with its best-known legendary, mythic and rare creatures. */
export function wrapperArtForSet(setCode: string, cards: readonly WrapperSourceCard[]): string[] {
  const code = setCode.toLowerCase()
  const creatures = uniqueByName(cards.filter((c) => isCreature(c) && (c.set === undefined || c.set.toLowerCase() === code)))
  const byName = new Map(creatures.map((c) => [frontName(c.name), c]))
  const picked = (SET_CREATURES[code] ?? []).map((name) => byName.get(name.toLowerCase())).filter((c): c is WrapperSourceCard => c !== undefined)
  if (picked.length >= MIN_CANDIDATES) return picked.slice(0, MAX_CANDIDATES).map((c) => c.id)
  const rest = creatures.filter((c) => !picked.includes(c)).sort(byFame)
  return [...picked, ...rest].slice(0, 6).map((c) => c.id)
}

/** Candidates for a cube's wrappers: creatures from the cube itself, best known first (or any card,
 *  if it has no creatures), so every cube gets wrappers without setting anything up. */
export function wrapperArtForCube(cards: readonly WrapperSourceCard[]): string[] {
  const unique = uniqueByName(cards)
  const creatures = unique.filter(isCreature)
  return [...(creatures.length > 0 ? creatures : unique)].sort(byFame).slice(0, MAX_CANDIDATES).map((c) => c.id)
}

/** One wrapper per pack: all different while there are enough to go round, and never opening with
 *  `lastFirst`, the one that led the previous draft. */
export function mixWrappers(candidates: readonly string[], packs: number, lastFirst: string | null, random: () => number = Math.random): string[] {
  if (candidates.length === 0) return []
  const order = shuffle([...candidates], random)
  if (order.length > 1 && order[0] === lastFirst) order.push(order.shift() as string)
  return Array.from({ length: packs }, (_, i) => order[i % order.length])
}

const LAST_KEY = 'doublestrike.draft.lastWrapper'

/** This player's wrappers for a draft that's starting, remembering which came first per set or cube. */
export function drawWrappers(sourceKey: string, candidates: readonly string[], packs: number): string[] {
  let last: Record<string, string> = {}
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}')
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) last = parsed as Record<string, string>
  } catch {
    // Unreadable: just no memory of last time.
  }
  const mix = mixWrappers(candidates, packs, last[sourceKey] ?? null)
  if (mix.length > 0) {
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify({ ...last, [sourceKey]: mix[0] }))
    } catch {
      // Storage full or blocked: the next draft may repeat a wrapper.
    }
  }
  return mix
}
