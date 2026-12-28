import { useEffect, useMemo, useState } from 'react'
import { fetchBracketEstimate, type BracketRequest } from '../api/commanderSpellbook'
import {
  describeBracket,
  estimateBracket,
  parseBracketResponse,
  type BracketEstimate,
  withGameChangers,
  withReviewedCards,
  type BracketFacts,
} from '../engine/deckBracket'
import { getSnapshots, type CardSnapshot } from '../storage/cardCache'
import { getDeckBracketSnapshot, saveDeckBracketSnapshot } from '../storage/deckBracketCache'
import { loadDeck } from '../storage/deckRepository'
import type { Deck, DeckCard, DeckSummary } from '../state/types'

export type DeckBracketState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; estimate: BracketEstimate; facts: BracketFacts; description: string }

/** Only Commander decks have a bracket. */
export function hasBracket(deck: Pick<DeckSummary, 'format' | 'cardCount'>): boolean {
  return deck.format === 'commander' && deck.cardCount > 0
}

/** The decklist as Spellbook wants it: names only, sorted so the same list always gives the same
 *  request (it doubles as the cache signature). Cards without a cached snapshot are left out. */
function requestFromCards(cards: DeckCard[], nameOf: (scryfallId: string) => string | undefined): BracketRequest {
  const commanders: string[] = []
  const main = new Map<string, number>()
  // Tokens and the sideboard (Maybeboard) aren't part of the 100 that gets played.
  for (const c of cards) {
    if (c.isToken || c.board !== 'mainboard') continue
    const name = nameOf(c.scryfallId)
    if (!name) continue
    if (c.isCommander) commanders.push(name)
    else main.set(name, (main.get(name) ?? 0) + c.quantity)
  }
  return {
    commanders: commanders.sort(),
    main: [...main].map(([name, quantity]) => ({ name, quantity })).sort((a, b) => a.name.localeCompare(b.name)),
  }
}

/** Every card name in the request, commanders included. */
function namesIn(request: BracketRequest): string[] {
  return [...request.commanders, ...request.main.map((c) => c.name)]
}

/** The ready state for some facts: the card lists applied, then the estimate. */
function readyState(request: BracketRequest, spellbookFacts: BracketFacts): DeckBracketState {
  const names = namesIn(request)
  const facts = withReviewedCards(withGameChangers(spellbookFacts, names), names)
  const estimate = estimateBracket(facts)
  return { status: 'ready', estimate, facts, description: describeBracket(estimate, facts) }
}

async function requestForSavedDeck(profileId: string, deckId: string): Promise<BracketRequest | null> {
  const deck = await loadDeck(profileId, deckId)
  if (!deck) return null
  const ids = deck.cards.map((c) => c.scryfallId)
  const snapshots = await getSnapshots(ids)
  const names = new Map(ids.map((id, i) => [id, snapshots[i]?.name]))
  return requestFromCards(deck.cards, (id) => names.get(id))
}

/** The bracket for one decklist: remembered per list, so it only goes online when the list changed. */
async function resolveBracket(profileId: string, deckId: string, request: BracketRequest): Promise<DeckBracketState> {
  const signature = JSON.stringify(request)
  let facts = (await getDeckBracketSnapshot(profileId, deckId, signature))?.facts
  if (!facts) {
    facts = parseBracketResponse(await fetchBracketEstimate(request))
    await saveDeckBracketSnapshot(profileId, deckId, { signature, facts, cachedAt: new Date().toISOString() })
  }
  return readyState(request, facts)
}

/**
 * Each Commander deck's bracket for the My Decks list. Worked out from Commander Spellbook
 * (api/commanderSpellbook.ts), one deck at a time, and shared with the Stats panel's cache.
 */
export function useDeckBrackets(profileId: string | null, decks: DeckSummary[]): Map<string, DeckBracketState> {
  const [states, setStates] = useState<Map<string, DeckBracketState>>(new Map())
  // Re-run only when a deck is added, removed or edited, not on every new array from the list.
  const decksKey = decks
    .filter(hasBracket)
    .map((d) => `${d.id}@${d.updatedAt}`)
    .join('|')

  useEffect(() => {
    if (!profileId) return
    const pid = profileId
    let cancelled = false
    const ids = decksKey ? decksKey.split('|').map((entry) => entry.slice(0, entry.lastIndexOf('@'))) : []
    const update = (id: string, state: DeckBracketState) => {
      if (!cancelled) setStates((prev) => new Map(prev).set(id, state))
    }

    async function run() {
      for (const id of ids) {
        if (cancelled) return
        try {
          const request = await requestForSavedDeck(pid, id)
          if (!request) continue
          setStates((prev) => (prev.get(id)?.status === 'ready' ? prev : new Map(prev).set(id, { status: 'loading' })))
          update(id, await resolveBracket(pid, id, request))
        } catch (err) {
          console.warn('[bracket] could not check deck', id, err)
          update(id, { status: 'error' })
        }
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [profileId, decksKey])

  return states
}

/** Waits this long after the last edit before re-checking, so adding ten cards is one request. */
const EDIT_SETTLE_MS = 1500

/** The open deck's bracket, for the Stats panel. null when the deck isn't a Commander deck. */
export function useOpenDeckBracket(
  profileId: string | null,
  deck: Deck,
  snapshots: Map<string, CardSnapshot>,
): DeckBracketState | null {
  const applies = hasBracket({
    format: deck.format,
    cardCount: deck.cards.filter((c) => !c.isToken && c.board === 'mainboard').length,
  })
  const signature = useMemo(
    () => (applies ? JSON.stringify(requestFromCards(deck.cards, (id) => snapshots.get(id)?.name)) : ''),
    [applies, deck.cards, snapshots],
  )
  const [state, setState] = useState<DeckBracketState>({ status: 'loading' })
  const deckId = deck.id

  useEffect(() => {
    if (!profileId || !signature) return
    let cancelled = false
    const request = JSON.parse(signature) as BracketRequest
    if (request.commanders.length === 0 && request.main.length === 0) return
    // A cached answer shows at once; only a real lookup waits for the edits to settle.
    const timer = setTimeout(() => {
      setState((prev) => (prev.status === 'error' ? { status: 'loading' } : prev))
      resolveBracket(profileId, deckId, request).then(
        (next) => !cancelled && setState(next),
        (err: unknown) => {
          console.warn('[bracket] could not check the open deck', err)
          if (!cancelled) setState({ status: 'error' })
        },
      )
    }, EDIT_SETTLE_MS)
    void getDeckBracketSnapshot(profileId, deckId, signature).then((cached) => {
      if (cancelled || !cached) return
      clearTimeout(timer)
      setState(readyState(request, cached.facts))
    })
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [profileId, deckId, signature])

  return applies ? state : null
}
