import { useCallback, useEffect, useRef, useState } from 'react'
import { getCardsByIdentifiers } from '../api/scryfall'
import type { ScryfallCard } from '../api/scryfallTypes'

export type PagedCards = {
  /** Every card fetched so far, by the key it was asked for (Scryfall id or Oracle id). */
  cards: Map<string, ScryfallCard>
  /** A page is on its way. */
  loading: boolean
  /** How many of the first `limit` keys have an answer (a card, or Scryfall had none). */
  settled: number
}

/**
 * Card data for a ranked list, fetched a page at a time: only the first `limit` keys are looked
 * up, and raising `limit` fetches just the new ones. Keys already answered are never asked for
 * again for the life of the component — the app's own lookup cache only covers Scryfall ids, not
 * Oracle ids. A failed request is forgotten so a later pass retries it.
 */
export function usePagedCards(keys: string[], kind: 'id' | 'oracle_id', limit: number): PagedCards {
  const [cards, setCards] = useState<Map<string, ScryfallCard>>(new Map())
  const [loading, setLoading] = useState(false)
  const [, bump] = useState(0)
  const settledKeys = useRef(new Set<string>())
  const requested = useRef(new Set<string>())
  const wanted = keys.slice(0, limit)
  const wantedKey = wanted.join(',')

  useEffect(() => {
    const missing = wanted.filter((key) => !requested.current.has(key))
    if (missing.length === 0) return
    for (const key of missing) requested.current.add(key)
    setLoading(true)
    void getCardsByIdentifiers(missing.map((key) => (kind === 'id' ? { id: key } : { oracle_id: key })))
      .then((resolved) => {
        setCards((prev) => {
          const next = new Map(prev)
          for (const card of resolved) next.set(kind === 'id' ? card.id : card.oracle_id, card)
          return next
        })
        for (const key of missing) settledKeys.current.add(key)
      })
      .catch(() => {
        for (const key of missing) requested.current.delete(key)
      })
      .finally(() => {
        setLoading(requested.current.size > settledKeys.current.size)
        bump((n) => n + 1)
      })
    // wantedKey stands in for `wanted`, a fresh array every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, kind])

  return { cards, loading, settled: wanted.filter((key) => settledKeys.current.has(key)).length }
}

/**
 * Calls `onReach` while the returned element (put it after a list's last item) is on screen —
 * again after each load, as long as it stays visible — so scrolling to the bottom keeps loading
 * more, and a page that filtering thinned out tops itself up without any scrolling at all.
 * `blocked` (a load in flight, or nothing more to load) holds it off.
 */
export function useLoadMoreTrigger(onReach: () => void, blocked: boolean): (element: HTMLElement | null) => void {
  const [visible, setVisible] = useState(false)
  const observer = useRef<IntersectionObserver | null>(null)
  const ref = useCallback((element: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    setVisible(false)
    if (!element) return
    // Starts loading a little before the very bottom, so the next cards are usually there by the
    // time the scroll reaches them.
    observer.current = new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), { rootMargin: '0px 0px 400px 0px' })
    observer.current.observe(element)
  }, [])
  useEffect(() => () => observer.current?.disconnect(), [])
  useEffect(() => {
    if (visible && !blocked) onReach()
  }, [visible, blocked, onReach])
  return ref
}
