import type { CardPrices } from '../api/scryfallTypes'

/** Non-foil market price in USD, falling back to the foil price, then the etched-foil price, for
 *  cards Scryfall only lists in those finishes (e.g. many Secret Lair prints). Returns undefined
 *  when Scryfall has no listing at all. */
export function getCardUsdPrice(card: { prices?: CardPrices }): number | undefined {
  const raw = card.prices?.usd ?? card.prices?.usd_foil ?? card.prices?.usd_etched
  if (raw == null) return undefined
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

/** The lowest price among this printing's finishes. */
export function getLowestUsdPrice(card: { prices?: CardPrices }): number | undefined {
  const values = [card.prices?.usd, card.prices?.usd_foil, card.prices?.usd_etched]
    .filter((raw): raw is string => raw != null)
    .map(Number)
    .filter(Number.isFinite)
  return values.length > 0 ? Math.min(...values) : undefined
}

/** A deck's worth if every card were its cheapest printing. A card with no known cheaper printing
 *  counts at the price of the one chosen, so an odd gap in the price data can't make the cheap
 *  version cost more than the real one. */
export function cheapestDeckTotal(cards: { quantity: number; chosen?: number; cheapest?: number | null }[]): number {
  return cards.reduce((sum, { quantity, chosen, cheapest }) => {
    const unit = Math.min(chosen ?? Infinity, cheapest ?? Infinity)
    return Number.isFinite(unit) ? sum + unit * quantity : sum
  }, 0)
}

export function formatUsd(value: number): string {
  return `$${value.toFixed(2)}`
}
