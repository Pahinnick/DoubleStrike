import { get, set } from 'idb-keyval'
import type { BracketFacts } from '../engine/deckBracket'
import { deckBracketsStore } from './db'

// The Game Changers list and Spellbook's combo database change every few months, so a deck nobody
// has edited is still re-checked once a month.
const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000

/** Raise when parseBracketResponse reads something differently, so saved results are checked again.
 *  2: the commander counts as a combo piece. 3: two-card combos that need setup count. */
const FACTS_VERSION = 3

export type DeckBracketSnapshot = {
  /** The decklist the facts were worked out from (see deckBracketSignature); any edit changes it. */
  signature: string
  facts: BracketFacts
  cachedAt: string
}

function key(profileId: string, deckId: string): string {
  return `${profileId}:${deckId}`
}

export async function getDeckBracketSnapshot(
  profileId: string,
  deckId: string,
  signature: string,
): Promise<DeckBracketSnapshot | undefined> {
  const snapshot = await get<DeckBracketSnapshot & { version?: number }>(key(profileId, deckId), deckBracketsStore)
  if (!snapshot || snapshot.version !== FACTS_VERSION || snapshot.signature !== signature) return undefined
  if (Date.now() - new Date(snapshot.cachedAt).getTime() > STALE_AFTER_MS) return undefined
  return snapshot
}

export async function saveDeckBracketSnapshot(profileId: string, deckId: string, snapshot: DeckBracketSnapshot): Promise<void> {
  await set(key(profileId, deckId), { ...snapshot, version: FACTS_VERSION }, deckBracketsStore)
}
