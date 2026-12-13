import { describe, expect, it } from 'vitest'
import { costSymbols, turnLabel } from './manaDisplay'

describe('costSymbols', () => {
  it('splits a mana cost into its symbols', () => {
    expect(costSymbols('{2}{R}{R}')).toEqual(['2', 'R', 'R'])
    expect(costSymbols('{X}{G/U}')).toEqual(['X', 'G/U'])
    expect(costSymbols('')).toEqual([])
    expect(costSymbols(undefined)).toEqual([])
  })
})

describe('turnLabel', () => {
  it('labels and tiers an average turn', () => {
    expect(turnLabel(1)).toEqual({ text: 'T1.0', tier: 'fast' })
    expect(turnLabel(3.2)).toEqual({ text: 'T3.2', tier: 'mid' })
    expect(turnLabel(5)).toEqual({ text: 'T5.0', tier: 'slow' })
    expect(turnLabel(null)).toEqual({ text: 'T10+', tier: 'slow' })
  })
})
