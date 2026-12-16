import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { draftCardKey } from './draftCard'
import { isDealtTo, loadOpenedRounds, loadSkipOpening, revealOrder, saveOpenedRounds, saveSkipOpening } from './packOpening'

describe('turning over a pack', () => {
  const rarities: Record<string, string> = { m: 'mythic', r: 'rare', u: 'uncommon', c1: 'common', c2: 'common' }
  const rarityOf = (id: string) => rarities[id]

  it('goes commons, uncommons, foil, then the rare last', () => {
    const foil = draftCardKey('c2', true)
    expect(revealOrder(['r', 'u', foil, 'c1'], rarityOf)).toEqual(['c1', 'u', foil, 'r'])
  })

  it('still ends on the first card dealt when no rarities have loaded', () => {
    const order = revealOrder(['r', draftCardKey('c2', true), 'c1'], () => undefined)
    expect(order[order.length - 1]).toBe('r')
    expect(order).toHaveLength(3)
  })

  it('keeps both copies of a repeated card', () => {
    expect(revealOrder(['c1', 'c1', 'm'], rarityOf)).toEqual(['c1', 'c1', 'm'])
  })
})

describe('whose pack it is', () => {
  it('reads the round and seat it was dealt to', () => {
    expect(isDealtTo('r1-s2-abc', 1, 2)).toBe(true)
    expect(isDealtTo('r1-s3-abc', 1, 2)).toBe(false)
    expect(isDealtTo('r0-s2-abc', 1, 2)).toBe(false)
  })
})

describe('what this player has opened', () => {
  beforeEach(() => {
    const items = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is remembered for this room only', () => {
    saveOpenedRounds('ABC234', [0, 1])
    expect(loadOpenedRounds('ABC234')).toEqual([0, 1])
    expect(loadOpenedRounds('XYZ789')).toEqual([])
  })

  it('remembers skipping, and starts with it off', () => {
    expect(loadSkipOpening()).toBe(false)
    saveSkipOpening(true)
    expect(loadSkipOpening()).toBe(true)
  })
})
