import { describe, expect, it } from 'vitest'
import type { CardSnapshot } from '../storage/cardCache'
import { chipInfo } from './cardChip'

function snap(over: Partial<CardSnapshot>): CardSnapshot {
  return { id: 'x', oracle_id: 'o', name: 'Card', mana_cost: '', cmc: 0, type_line: '', colors: [], color_identity: [], legalities: {}, cachedAt: '2026-01-01T00:00:00Z', ...over }
}

describe('chipInfo', () => {
  it('frames a creature by its colors and shows P/T plus counter piles', () => {
    const info = chipInfo(snap({ type_line: 'Legendary Creature — Elf Druid', colors: ['G', 'B'], cmc: 3, mana_cost: '{1}{B}{G}', power: '2', toughness: '1' }), 'front', [
      { power: 1, toughness: 1 },
      { power: 1, toughness: 0 },
    ])
    expect(info.frame).toEqual(['B', 'G'])
    expect(info.typeWord).toBe('Creature')
    expect(info.cost).toEqual(['1', 'B', 'G'])
    expect(info.pt).toEqual({ power: '4', toughness: '2' })
  })

  it('frames a basic land by the mana it makes', () => {
    const info = chipInfo(snap({ type_line: 'Basic Land — Forest', produced_mana: ['G'] }))
    expect(info.frame).toEqual(['G'])
    expect(info.typeWord).toBe('Land')
    expect(info.cost).toEqual([])
    expect(info.pt).toBeUndefined()
  })

  it('leaves a colorless artifact unframed and reads artifact creatures as creatures', () => {
    expect(chipInfo(snap({ type_line: 'Artifact', cmc: 1 })).frame).toEqual([])
    expect(chipInfo(snap({ type_line: 'Artifact Creature — Golem', power: '3', toughness: '3' })).typeWord).toBe('Creature')
  })

  it('keeps non-numeric P/T as printed', () => {
    expect(chipInfo(snap({ type_line: 'Creature — Avatar', power: '*', toughness: '1+*' }), 'front', [{ power: 1, toughness: 1 }]).pt).toEqual({ power: '*', toughness: '1+*' })
  })

  it('uses the showing face of a double-faced card', () => {
    const dfc = snap({
      type_line: 'Creature — Human Werewolf // Creature — Werewolf',
      colors: ['G'],
      cmc: 2,
      mana_cost: '{1}{G}',
      power: '2',
      toughness: '2',
      card_faces: [
        { name: 'Front', mana_cost: '{1}{G}', type_line: 'Creature — Human Werewolf', colors: ['G'], power: '2', toughness: '2' },
        { name: 'Back', mana_cost: '', type_line: 'Creature — Werewolf', colors: ['G'], power: '4', toughness: '4' },
      ],
    })
    expect(chipInfo(dfc, 'back').pt).toEqual({ power: '4', toughness: '4' })
    expect(chipInfo(dfc, 'back').cost).toEqual([])
    expect(chipInfo(dfc, 'front').cost).toEqual(['1', 'G'])
    expect(chipInfo(dfc, 'front').pt).toEqual({ power: '2', toughness: '2' })
  })
})
