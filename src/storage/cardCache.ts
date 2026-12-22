import { clear, getMany, set, setMany } from 'idb-keyval'
import { getCastingManaCost, getDisplayImage } from '../api/scryfall'
import type { CardFace, CardPrices, ImageUris, LegalityStatus, RelatedCard, ScryfallCard } from '../api/scryfallTypes'
import { cardSnapshotsStore, cheapestPricesStore } from './db'

const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000

/** Bumped whenever toSnapshot starts keeping something new Playtest needs, so snapshots saved
 *  before then are re-fetched straight away instead of whenever their week runs out.
 *  3: planeswalkers' printed loyalty.
 *  2: dungeons, emblems, the Ring, the Monarch, the Initiative and Day/Night (isGameHelperPart). */
export const RELATED_PARTS_VERSION = 3

/**
 * Scryfall lists the game's helper cards as plain "combo pieces" in `all_parts`, the same as a
 * card's actual combo partners, so they need picking out by type: dungeons (venture, the
 * Initiative's Undercity), emblems (a planeswalker's, and "The Ring" for the Ring tempting you),
 * and the type-less "Card" helpers — The Monarch, Day // Night. Set checklist cards are "Card" too
 * and are left out.
 */
export function isGameHelperPart(part: RelatedCard): boolean {
  if (part.component !== 'combo_piece') return false
  const faces = part.type_line.split(' // ').map((t) => t.trim())
  if (faces.some((t) => t.startsWith('Dungeon') || t.startsWith('Emblem'))) return true
  return faces.every((t) => t === 'Card') && !/checklist/i.test(part.name)
}

export type CardSnapshot = {
  id: string
  oracle_id: string
  name: string
  mana_cost: string
  cmc: number
  type_line: string
  colors: string[]
  color_identity: string[]
  produced_mana?: string[]
  image_uris?: ImageUris
  card_faces?: CardFace[]
  /** Optional so existing pre-this-field cached snapshots (and hand-built test fixtures) still satisfy the type. */
  layout?: string
  /** The token-like subset of Scryfall's `all_parts` (see isTokenLikePart) — every card this
   *  card can turn into without being its own separate deck slot: a real token (component: 'token'),
   *  or what it melds into (e.g. Bruna/Gisela → Brisela, Voice of Nightmares — you never own a
   *  literal copy of the meld result, same as a token), or an emblem it gives you. Plain combo pieces (e.g. a checklist card)
   *  are still excluded — those genuinely are just other real cards, not a "this doesn't take a deck
   *  slot" reference. Optional/omitted when the card makes none; also absent on snapshots cached
   *  before this field existed, until they're refreshed (like `layout`). */
  related_tokens?: RelatedCard[]
  /** Which version of the related_tokens rules this snapshot was saved under (RELATED_PARTS_VERSION);
   *  absent means 1, from before helper cards were kept. */
  relatedPartsVersion?: number
  /** Optional: absent on snapshots cached before it existed, until they're refreshed. */
  artist?: string
  /** Printed power/toughness (strings, e.g. '*'). Front face's for a double-faced card — the back
   *  face's live on card_faces[1]. Absent on non-creatures, and on snapshots cached before these
   *  fields existed until they're refreshed. */
  power?: string
  toughness?: string
  /** A planeswalker's printed starting loyalty. Front face's for a double-faced card. */
  loyalty?: string
  /** Scryfall's rarity word. Absent on snapshots cached before this field existed. */
  rarity?: string
  legalities: Record<string, LegalityStatus>
  prices?: CardPrices
  cachedAt: string
}

/** Whether an `all_parts` entry is something the card makes rather than another real card: a token,
 *  a meld result, or a game helper card (emblems, dungeons, the Ring, the Monarch… see
 *  isGameHelperPart, which picks those out of Scryfall's `combo_piece` entries). */
export function isTokenLikePart(part: RelatedCard): boolean {
  return part.component === 'token' || part.component === 'meld_result' || isGameHelperPart(part)
}

export function toSnapshot(card: ScryfallCard): CardSnapshot {
  return {
    id: card.id,
    oracle_id: card.oracle_id,
    name: card.name,
    mana_cost: getCastingManaCost(card),
    // Reversible cards (layout "reversible_card" — e.g. the ECL "Steam Vents" or SLD "Dragonlord
    // Atarka") have no top-level cmc/type_line/colors at all; each face is really its own full
    // card, so these only exist per-face. Fall back to the front face's, the same "prefer
    // card_faces[0]" resolution getCastingManaCost already does for mana_cost.
    cmc: card.cmc ?? card.card_faces?.[0]?.cmc ?? 0,
    type_line: card.type_line ?? card.card_faces?.[0]?.type_line ?? '',
    colors: card.colors ?? card.card_faces?.[0]?.colors ?? [],
    color_identity: card.color_identity,
    produced_mana: card.produced_mana,
    image_uris: card.image_uris,
    card_faces: card.card_faces,
    layout: card.layout,
    related_tokens: card.all_parts?.filter(isTokenLikePart),
    relatedPartsVersion: RELATED_PARTS_VERSION,
    artist: card.artist ?? card.card_faces?.[0]?.artist,
    power: card.power ?? card.card_faces?.[0]?.power,
    toughness: card.toughness ?? card.card_faces?.[0]?.toughness,
    loyalty: card.loyalty ?? card.card_faces?.[0]?.loyalty,
    rarity: card.rarity,
    legalities: card.legalities,
    prices: card.prices,
    cachedAt: new Date().toISOString(),
  }
}

export function getSnapshotImage(snapshot: CardSnapshot, face: 'front' | 'back' = 'front'): ImageUris | undefined {
  return getDisplayImage(snapshot, face)
}

// Layouts where the two faces are physically distinct sides of one card (you flip the
// card over to see the other one) — as opposed to split/adventure, where both halves are
// printed on the same face and there's nothing to flip. Only these are offered as a
// "Flip/Transform" action; see PlaytestView.tsx's context menu.
const FLIPPABLE_LAYOUTS = new Set(['transform', 'modal_dfc', 'flip', 'double_faced_token', 'reversible_card'])

export function isFlippableSnapshot(snapshot: CardSnapshot): boolean {
  return (snapshot.card_faces?.length ?? 0) > 1 && !!snapshot.layout && FLIPPABLE_LAYOUTS.has(snapshot.layout)
}

export function isSnapshotStale(snapshot: CardSnapshot): boolean {
  if ((snapshot.relatedPartsVersion ?? 1) < RELATED_PARTS_VERSION) return true
  return Date.now() - new Date(snapshot.cachedAt).getTime() > STALE_AFTER_MS
}

/** What a card is worth in loyalty counters when that face enters play: its printed number, or
 *  undefined for anything that isn't a planeswalker (or whose loyalty is X). */
export function printedLoyalty(snapshot: CardSnapshot | undefined, back = false): number | undefined {
  const loyalty = back ? snapshot?.card_faces?.[1]?.loyalty : (snapshot?.card_faces?.[0]?.loyalty ?? snapshot?.loyalty)
  return loyalty !== undefined && /^\d+$/.test(loyalty) ? Number(loyalty) : undefined
}

export async function getSnapshot(id: string): Promise<CardSnapshot | undefined> {
  const [snapshot] = await getMany<CardSnapshot>([id], cardSnapshotsStore)
  return snapshot
}

export async function getSnapshots(ids: string[]): Promise<(CardSnapshot | undefined)[]> {
  if (ids.length === 0) return []
  return getMany<CardSnapshot>(ids, cardSnapshotsStore)
}

// The "Cache fetched card data locally" setting, applied here rather than at each call site:
// several places save snapshots (adding a card, swapping a printing, importing a deck) and the
// ones that didn't check the setting for themselves kept writing with it switched off.
let persistenceEnabled = true

export function setCardCachePersistence(enabled: boolean): void {
  persistenceEnabled = enabled
}

export async function saveSnapshot(card: ScryfallCard): Promise<void> {
  if (!persistenceEnabled) return
  await set(card.id, toSnapshot(card), cardSnapshotsStore)
}

export async function saveSnapshots(cards: ScryfallCard[]): Promise<void> {
  if (cards.length === 0 || !persistenceEnabled) return
  const entries: [string, CardSnapshot][] = cards.map((card) => [card.id, toSnapshot(card)])
  await setMany(entries, cardSnapshotsStore)
}

/** Wipes every persisted card snapshot — the Settings "Clear cached card data" button. Pair with
 *  api/scryfall.ts's resetInMemoryCardCache() so the in-memory layer doesn't just re-serve what
 *  was just cleared here for the rest of the session. */
export async function clearCardCache(): Promise<void> {
  await clear(cardSnapshotsStore)
  await clear(cheapestPricesStore)
}

/** A card's oracle id. Reversible cards carry it only on their faces. */
export function snapshotOracleId(snapshot: CardSnapshot): string | undefined {
  return snapshot.oracle_id || snapshot.card_faces?.[0]?.oracle_id
}

export type CheapestPrice = {
  /** null: no printing has a price, which is an answer, unlike a missing entry. */
  usd: number | null
  cachedAt: string
}

export function isCheapestPriceStale(entry: CheapestPrice): boolean {
  return Date.now() - new Date(entry.cachedAt).getTime() > STALE_AFTER_MS
}

export async function getCheapestPrices(oracleIds: string[]): Promise<(CheapestPrice | undefined)[]> {
  if (oracleIds.length === 0) return []
  return getMany<CheapestPrice>(oracleIds, cheapestPricesStore)
}

export async function saveCheapestPrices(prices: Map<string, number | null>): Promise<void> {
  if (prices.size === 0 || !persistenceEnabled) return
  const cachedAt = new Date().toISOString()
  await setMany(
    [...prices].map(([id, usd]): [string, CheapestPrice] => [id, { usd, cachedAt }]),
    cheapestPricesStore,
  )
}
