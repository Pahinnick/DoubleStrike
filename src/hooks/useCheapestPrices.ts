import { useEffect, useState } from 'react'
import { fetchCheapestPrices } from '../api/scryfall'
import { getCheapestPrices, isCheapestPriceStale, saveCheapestPrices } from '../storage/cardCache'

/** Answers fetched this session, by oracle id. Also what keeps the prices around when saving card
 *  data is switched off in Settings. */
const fetched = new Map<string, number | null>()
/** Lookups in the air, by oracle id, so an edit to the deck midway doesn't ask for the same again. */
const inFlight = new Map<string, Promise<void>>()

/** Resolves once every id has been asked about; the ones whose request failed stay out of `fetched`. */
async function load(oracleIds: string[]): Promise<void> {
  const missing = oracleIds.filter((id) => !inFlight.has(id))
  if (missing.length > 0) {
    const request = fetchCheapestPrices(missing)
      .then(async (prices) => {
        for (const [id, usd] of prices) fetched.set(id, usd)
        await saveCheapestPrices(prices)
      })
      .catch(() => undefined)
      .finally(() => missing.forEach((id) => inFlight.delete(id)))
    for (const id of missing) inFlight.set(id, request)
  }
  await Promise.all(oracleIds.map((id) => inFlight.get(id)))
}

/** Forgets this session's answers. Paired with the Settings "Clear cached card data" button. */
export function resetCheapestPriceSession(): void {
  fetched.clear()
}

export type CheapestPrices = {
  /** USD by oracle id. null: no printing has a price. Missing: not known (yet). */
  prices: Map<string, number | null>
  loading: boolean
}

/** What each card costs in its cheapest printing, whichever one the deck uses. Keyed by oracle id,
 *  since the answer is the same for every printing of a card. */
export function useCheapestPrices(oracleIds: string[]): [CheapestPrices, () => Promise<void>] {
  const [state, setState] = useState<CheapestPrices & { idsKey?: string }>({ prices: new Map(), loading: true })
  const ids = [...new Set(oracleIds)].sort()
  const idsKey = ids.join('|')

  useEffect(() => {
    let cancelled = false
    async function run() {
      const saved = await getCheapestPrices(ids).catch(() => [])
      const prices = new Map<string, number | null>()
      const toFetch: string[] = []
      ids.forEach((id, index) => {
        const entry = saved[index]
        if (fetched.has(id)) prices.set(id, fetched.get(id)!)
        else {
          if (entry) prices.set(id, entry.usd)
          if (!entry || isCheapestPriceStale(entry)) toFetch.push(id)
        }
      })
      if (cancelled) return
      setState({ prices: new Map(prices), loading: toFetch.length > 0, idsKey })
      if (toFetch.length === 0) return
      await load(toFetch)
      if (cancelled) return
      for (const id of toFetch) if (fetched.has(id)) prices.set(id, fetched.get(id)!)
      setState({ prices, loading: false, idsKey })
    }
    void run()
    return () => {
      cancelled = true
    }
    // idsKey stands in for `ids`, which is a new array every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  async function refresh() {
    await load(ids)
    setState((prev) => {
      const prices = new Map(prev.prices)
      for (const id of ids) if (fetched.has(id)) prices.set(id, fetched.get(id)!)
      return { ...prev, prices, loading: false }
    })
  }

  // Until the lookup for the current cards has reported back, what's here is the previous deck's.
  return [{ prices: state.prices, loading: state.loading || state.idsKey !== idsKey }, refresh]
}
