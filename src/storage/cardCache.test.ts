import { describe, expect, it } from 'vitest'
import type { ScryfallCard } from '../api/scryfallTypes'
import type { RelatedCard } from '../api/scryfallTypes'
import { isFlippableSnapshot, isGameHelperPart, isSnapshotStale, isTokenLikePart, toSnapshot, type CardSnapshot } from './cardCache'

function part(name: string, component: RelatedCard['component'], type_line: string): RelatedCard {
  return { object: 'related_card', id: name, component, name, type_line, uri: `https://api.scryfall.com/cards/${name}` }
}

// Real all_parts entries, as Scryfall lists them (2026-12).
describe('isGameHelperPart', () => {
  it('keeps dungeons, emblems, the Ring, the Monarch, the Initiative and Day/Night', () => {
    for (const p of [
      part('Lost Mine of Phandelver', 'combo_piece', 'Dungeon'),
      part('Undercity // The Initiative', 'combo_piece', 'Dungeon — Undercity // Card'),
      part('The Ring // The Ring Tempts You', 'combo_piece', 'Emblem // Card'),
      part('Chandra, Torch of Defiance Emblem', 'combo_piece', 'Emblem — Chandra'),
      part('The Monarch', 'combo_piece', 'Card'),
      part('Day // Night', 'combo_piece', 'Card // Card'),
    ]) {
      expect(isGameHelperPart(p), p.name).toBe(true)
    }
  })

  it('leaves out real combo partners and set checklist cards', () => {
    for (const p of [
      part('Hero of Bladehold', 'combo_piece', 'Creature — Human Knight'),
      part('Brutal Cathar // Moonrage Brute', 'combo_piece', 'Creature — Human Soldier Werewolf // Creature — Werewolf'),
      part('Eldritch Moon Checklist', 'combo_piece', 'Card'),
      part('Soldier', 'token', 'Token Creature — Soldier'),
    ]) {
      expect(isGameHelperPart(p), p.name).toBe(false)
    }
  })
})

function makeSnapshot(overrides: Partial<CardSnapshot>): CardSnapshot {
  return {
    id: 'test-id',
    oracle_id: 'test-oracle-id',
    name: 'Test Card',
    mana_cost: '',
    cmc: 0,
    type_line: 'Creature',
    colors: [],
    color_identity: [],
    layout: 'normal',
    legalities: {},
    cachedAt: new Date().toISOString(),
    ...overrides,
  }
}

const twoFaces = [
  { name: 'Front', mana_cost: '{1}{R}' },
  { name: 'Back', mana_cost: '' },
]

describe('isFlippableSnapshot', () => {
  it('is true for transform/MDFC/flip/token/reversible layouts with two faces', () => {
    for (const layout of ['transform', 'modal_dfc', 'flip', 'double_faced_token', 'reversible_card']) {
      expect(isFlippableSnapshot(makeSnapshot({ layout, card_faces: twoFaces }))).toBe(true)
    }
  })

  it('is false for split/adventure cards even though they have card_faces', () => {
    expect(isFlippableSnapshot(makeSnapshot({ layout: 'split', card_faces: twoFaces }))).toBe(false)
    expect(isFlippableSnapshot(makeSnapshot({ layout: 'adventure', card_faces: twoFaces }))).toBe(false)
  })

  it('is false for a normal single-faced card', () => {
    expect(isFlippableSnapshot(makeSnapshot({ layout: 'normal', card_faces: undefined }))).toBe(false)
  })

  it('is false for a transform layout with only one face somehow present', () => {
    expect(isFlippableSnapshot(makeSnapshot({ layout: 'transform', card_faces: [twoFaces[0]] }))).toBe(false)
  })
})

describe('toSnapshot', () => {
  it('uses the top-level type_line when present', () => {
    const card: ScryfallCard = {
      id: 'test-id',
      oracle_id: 'test-oracle-id',
      name: 'Test Card',
      layout: 'normal',
      cmc: 1,
      type_line: 'Creature — Human',
      color_identity: [],
      legalities: {},
    }
    expect(toSnapshot(card).type_line).toBe('Creature — Human')
  })

  it('falls back to the front face cmc/type_line/colors for reversible cards, which have no top-level ones', () => {
    // Scryfall's "reversible_card" layout (e.g. Steam Vents from the ECL reversible frames, or SLD's
    // Dragonlord Atarka) omits cmc, type_line, mana_cost, and colors from the top-level card object
    // entirely — each face is really its own full card, so those only exist per-face — meaning a real
    // API response can violate ScryfallCard's `cmc: number` / `type_line: string` typing.
    const card = {
      id: 'test-id',
      oracle_id: 'test-oracle-id',
      name: 'Dragonlord Atarka // Dragonlord Atarka',
      layout: 'reversible_card',
      color_identity: ['G', 'R'],
      legalities: {},
      card_faces: [
        { name: 'Dragonlord Atarka', mana_cost: '{5}{R}{G}', cmc: 7, type_line: 'Legendary Creature — Elder Dragon', colors: ['G', 'R'] },
        { name: 'Dragonlord Atarka', mana_cost: '{5}{R}{G}', cmc: 7, type_line: 'Legendary Creature — Elder Dragon', colors: ['G', 'R'] },
      ],
    } as unknown as ScryfallCard
    const snapshot = toSnapshot(card)
    expect(snapshot.cmc).toBe(7)
    expect(snapshot.type_line).toBe('Legendary Creature — Elder Dragon')
    expect(snapshot.colors).toEqual(['G', 'R'])
  })

  it('defaults cmc to 0 and type_line to empty when neither the card nor any face has one', () => {
    const card = {
      id: 'test-id',
      oracle_id: 'test-oracle-id',
      name: 'Edge Case',
      layout: 'normal',
      color_identity: [],
      legalities: {},
    } as unknown as ScryfallCard
    const snapshot = toSnapshot(card)
    expect(snapshot.cmc).toBe(0)
    expect(snapshot.type_line).toBe('')
  })
})

describe('isSnapshotStale', () => {
  it('refreshes a snapshot saved before helper cards or loyalty were kept, however new', () => {
    expect(isSnapshotStale(makeSnapshot({}))).toBe(true)
    expect(isSnapshotStale(makeSnapshot({ relatedPartsVersion: 2 }))).toBe(true)
    expect(isSnapshotStale(makeSnapshot({ relatedPartsVersion: 3 }))).toBe(false)
  })
})

describe('isTokenLikePart', () => {
  const part = (component: 'token' | 'meld_part' | 'meld_result' | 'combo_piece', type_line: string) =>
    ({ object: 'related_card', id: 'x', component, name: 'X', type_line, uri: '' }) as Parameters<typeof isTokenLikePart>[0]

  it('keeps tokens, meld results, emblems and other helper cards', () => {
    expect(isTokenLikePart(part('token', 'Token Creature — Goblin'))).toBe(true)
    expect(isTokenLikePart(part('meld_result', 'Legendary Creature — Angel'))).toBe(true)
    // Scryfall lists emblems as combo pieces (e.g. Sephiroth, One-Winged Angel Emblem).
    expect(isTokenLikePart(part('combo_piece', 'Emblem'))).toBe(true)
    expect(isTokenLikePart(part('combo_piece', 'Emblem — Elspeth'))).toBe(true)
    expect(isTokenLikePart(part('combo_piece', 'Dungeon'))).toBe(true)
  })

  it('drops other real cards and the card itself', () => {
    expect(isTokenLikePart(part('combo_piece', 'Legendary Creature — Human Avatar Soldier'))).toBe(false)
    expect(isTokenLikePart(part('meld_part', 'Legendary Creature — Angel Horror'))).toBe(false)
  })
})
