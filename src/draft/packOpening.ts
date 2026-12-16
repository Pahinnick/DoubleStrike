/**
 * Opening your own pack: which pack is yours to open, and the order its cards turn over in. Every
 * round each player is dealt one sealed pack; everything passed to them afterwards is already open.
 */
import type { Seat } from '../net/protocol'
import { parseDraftCardKey } from './draftCard'

/** Commons first, the rare last, like flicking through a real booster. */
function revealRank(key: string, rarityOf: (scryfallId: string) => string | undefined): number {
  const { scryfallId, foil } = parseDraftCardKey(key)
  const rarity = rarityOf(scryfallId)
  if (rarity === 'rare' || rarity === 'mythic') return 4
  if (foil) return 3
  if (rarity === 'uncommon') return 2
  return rarity === 'special' || rarity === 'bonus' ? 1 : 0
}

/** The order a set booster's cards turn over in. A booster arrives rares-first (boosters.ts), so it's
 *  walked backwards, then settled by rarity. Where rarities haven't loaded, the backwards order
 *  alone already ends on the rare. */
export function revealOrder(cards: readonly string[], rarityOf: (scryfallId: string) => string | undefined): string[] {
  const backwards = [...cards].reverse()
  if (!cards.some((key) => rarityOf(parseDraftCardKey(key).scryfallId) !== undefined)) {
    return [...backwards.filter((key) => parseDraftCardKey(key).foil), ...backwards.filter((key) => !parseDraftCardKey(key).foil)]
  }
  return backwards
    .map((key, index) => ({ key, index, rank: revealRank(key, rarityOf) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ key }) => key)
}

/** Whether this pack was dealt to `seat` at the start of its round, rather than passed along — its
 *  id says who it was made for (packBuilder's makePackId). */
export function isDealtTo(packId: string, round: number, seat: Seat): boolean {
  return packId.startsWith(`r${round}-s${seat}-`)
}

// Which rounds' packs this player has already torn open, per draft room, so leaving and rejoining
// mid-round (or the pack coming back round the table) doesn't seal it again.
const OPENED_KEY = 'doublestrike.draft.opened'
const SKIP_KEY = 'doublestrike.draft.skipOpening'

export function loadOpenedRounds(room: string): number[] {
  try {
    const saved = JSON.parse(localStorage.getItem(OPENED_KEY) ?? 'null') as { room?: unknown; rounds?: unknown } | null
    if (saved?.room !== room || !Array.isArray(saved.rounds)) return []
    return saved.rounds.filter((r): r is number => typeof r === 'number')
  } catch {
    return []
  }
}

export function saveOpenedRounds(room: string, rounds: readonly number[]): void {
  try {
    localStorage.setItem(OPENED_KEY, JSON.stringify({ room, rounds }))
  } catch {
    // Storage full or blocked: a rejoin may show the pack sealed again, nothing worse.
  }
}

export function loadSkipOpening(): boolean {
  try {
    return localStorage.getItem(SKIP_KEY) === 'true'
  } catch {
    return false
  }
}

export function saveSkipOpening(skip: boolean): void {
  try {
    localStorage.setItem(SKIP_KEY, String(skip))
  } catch {
    // The choice still holds for this draft.
  }
}
