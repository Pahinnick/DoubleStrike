import { describe, expect, it } from 'vitest'
import {
  averageManaValue,
  checkLandCount,
  evaluateCoverage,
  landDropOdds,
  recommendTotalLands,
  splitLandsByColorNeed,
} from './manaRecommendation'

describe('averageManaValue', () => {
  it('is 0 for an empty deck', () => {
    expect(averageManaValue([])).toBe(0)
  })

  it('weights by quantity', () => {
    // Three copies of a 1-drop, one copy of a 5-drop: (3*1 + 1*5) / 4 = 2
    expect(averageManaValue([{ cmc: 1, quantity: 3 }, { cmc: 5, quantity: 1 }])).toBeCloseTo(2, 10)
  })
})

describe('recommendTotalLands', () => {
  it("matches Karsten's worked Commander example: 3.0 average, 10 ramp pieces → 38", () => {
    expect(recommendTotalLands(3, 100, 10)).toBe(38)
  })

  it('asks for more lands as the curve rises and fewer with more ramp', () => {
    expect(recommendTotalLands(4, 100)).toBeGreaterThan(recommendTotalLands(2, 100))
    expect(recommendTotalLands(3, 100, 12)).toBeLessThan(recommendTotalLands(3, 100))
  })

  it('scales the 60-card formula to smaller decks', () => {
    expect(recommendTotalLands(3, 60)).toBe(25)
    expect(recommendTotalLands(3, 40)).toBe(17)
    expect(recommendTotalLands(3, 0)).toBe(0)
  })
})

describe('landDropOdds', () => {
  it('drops sharply with each extra turn of land drops', () => {
    const t3 = landDropOdds(99, 38, 3)
    const t4 = landDropOdds(99, 38, 4)
    const t5 = landDropOdds(99, 38, 5)
    expect(t3).toBeGreaterThan(t4)
    expect(t4).toBeGreaterThan(t5)
    // Checked against an independent script: 38 lands in 99 → about 85% / 67% / 48%.
    expect(t3).toBeCloseTo(0.85, 2)
    expect(t4).toBeCloseTo(0.67, 2)
    expect(t5).toBeCloseTo(0.48, 2)
  })

  it('gives fewer lands worse odds, and no lands no chance', () => {
    expect(landDropOdds(99, 30, 4)).toBeLessThan(landDropOdds(99, 38, 4))
    expect(landDropOdds(99, 0, 3)).toBe(0)
  })
})

describe('splitLandsByColorNeed', () => {
  it('returns empty when there are no colored pips', () => {
    expect(splitLandsByColorNeed(38, {})).toEqual({})
  })

  it('gives everything to a mono-colored deck', () => {
    expect(splitLandsByColorNeed(24, { G: 30 })).toEqual({ G: 24 })
  })

  it('splits proportionally to pip counts', () => {
    expect(splitLandsByColorNeed(30, { U: 20, G: 10 })).toEqual({ U: 20, G: 10 })
  })

  it('rounds each color independently', () => {
    // 5 lands over 2:1 pips → exact shares 3.33/1.67 → round to 3/2 independently.
    expect(splitLandsByColorNeed(5, { U: 2, G: 1 })).toEqual({ U: 3, G: 2 })
  })

  it('deliberately allows per-color targets to sum to more than totalLands — a dual land can cover two colors\' targets at once, so this is a source-count target per color, not a disjoint-slot count', () => {
    // Even 50/50 split of 3 lands: each color independently wants ~1.5 → rounds to 2, summing to
    // 4 > 3. Real coverage: 3 WU duals alone would give both colors a source count of 3, clearing
    // both targets — nobody needs 4 physical lands just because two colors each "want" 2.
    const split = splitLandsByColorNeed(3, { W: 1, U: 1 })
    expect(split).toEqual({ W: 2, U: 2 })
    const sum = Object.values(split).reduce((s, n) => s + (n ?? 0), 0)
    expect(sum).toBeGreaterThan(3)
  })
})

describe('evaluateCoverage', () => {
  it('is good when there is no suggested target at all', () => {
    expect(evaluateCoverage(0, 0)).toBe('good')
    expect(evaluateCoverage(5, 0)).toBe('good')
  })

  it('is good on an exact match', () => {
    expect(evaluateCoverage(19, 19)).toBe('good')
  })

  it('is good when a dual-heavy manabase overshoots the target, as designed', () => {
    // Matches the splitLandsByColorNeed scenario: two colors each "want" more than their fair
    // share of duals would provide once overlap is accounted for.
    expect(evaluateCoverage(24, 19)).toBe('good')
  })

  it('is low when meaningfully under the target', () => {
    expect(evaluateCoverage(10, 19)).toBe('low')
  })

  it('is high when wildly over the target', () => {
    expect(evaluateCoverage(40, 19)).toBe('high')
  })
})

describe('checkLandCount', () => {
  it('calls a real shortfall short, by how many', () => {
    expect(checkLandCount(38, 43)).toEqual({ verdict: 'short', by: 5 })
  })

  it('is on track from one under to three over', () => {
    expect(checkLandCount(42, 43)).toEqual({ verdict: 'on-track', by: 0 })
    expect(checkLandCount(43, 43)).toEqual({ verdict: 'on-track', by: 0 })
    expect(checkLandCount(46, 43)).toEqual({ verdict: 'on-track', by: 0 })
  })

  it('flags lands well past the target as extra', () => {
    expect(checkLandCount(38, 31)).toEqual({ verdict: 'extra', by: 7 })
  })
})
