import { describe, expect, it } from 'vitest'
import { cheapestDeckTotal, getLowestUsdPrice } from './price'

describe('getLowestUsdPrice', () => {
  it('takes the cheapest finish, even when that is a foil', () => {
    expect(getLowestUsdPrice({ prices: { usd: '0.68', usd_foil: '0.32', usd_etched: null } })).toBe(0.32)
    expect(getLowestUsdPrice({ prices: { usd: null, usd_foil: null } })).toBeUndefined()
    expect(getLowestUsdPrice({})).toBeUndefined()
  })
})

describe('cheapestDeckTotal', () => {
  it('adds up the cheapest printing of every copy', () => {
    expect(cheapestDeckTotal([{ quantity: 1, chosen: 40, cheapest: 1.5 }, { quantity: 10, chosen: 2, cheapest: 0.1 }])).toBeCloseTo(2.5)
  })

  it('never charges more than the printing already chosen', () => {
    expect(cheapestDeckTotal([{ quantity: 2, chosen: 1, cheapest: 3 }])).toBe(2)
    expect(cheapestDeckTotal([{ quantity: 1, chosen: 5, cheapest: null }])).toBe(5)
  })

  it('counts a card priced only in another printing, and skips one with no price at all', () => {
    expect(cheapestDeckTotal([{ quantity: 1, cheapest: 4 }, { quantity: 1, cheapest: null }])).toBe(4)
  })
})
