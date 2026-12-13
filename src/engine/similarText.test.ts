import { describe, expect, it } from 'vitest'
import { buildTextIndex, findSimilarByText, normalizeOracleText, textTerms, type TextCard } from './similarText'

const card = (oracleId: string, name: string, text: string, typeLine: string, cmc: number): TextCard => ({ oracleId, name, text, typeLine, cmc })

describe('normalizeOracleText', () => {
  it('drops reminder text and reads the card\'s own name (and its short form) as ~', () => {
    expect(normalizeOracleText('Krenko, Mob Boss deals 2 damage. Flying (This creature can\'t be blocked.)', 'Krenko, Mob Boss')).toBe(
      '~ deals 2 damage flying',
    )
    expect(normalizeOracleText('Whenever Krenko attacks, sacrifice Krenko.', 'Krenko, Tin Street Kingpin')).toBe('whenever ~ attacks sacrifice ~')
    expect(normalizeOracleText('{T}: Add {R}.', 'X')).toBe('{t} add {r}')
  })

  it('handles each face of a double-faced card', () => {
    expect(normalizeOracleText('Fire deals 2 damage. Ice taps it.', 'Fire // Ice')).toBe('~ deals 2 damage ~ taps it')
  })
})

describe('textTerms', () => {
  it('keeps meaningful words and every two-word phrase', () => {
    expect(textTerms('~ deals 3 damage to any target')).toEqual([
      '~',
      '~ deals',
      'deals',
      'deals 3',
      '3',
      '3 damage',
      'damage',
      'damage to',
      'to any',
      'any target',
      'target',
    ])
  })
})

// A small pool: burn spells, token makers, card draw, and filler so common words stay common.
const pool: TextCard[] = [
  card('bolt', 'Lightning Bolt', 'Lightning Bolt deals 3 damage to any target.', 'Instant', 1),
  card('shock', 'Shock', 'Shock deals 2 damage to any target.', 'Instant', 1),
  card('chain', 'Chain Lightning', 'Chain Lightning deals 3 damage to any target. Then that player may copy this spell.', 'Sorcery', 1),
  card('incin', 'Incinerate', "Incinerate deals 3 damage to any target. A creature dealt damage this way can't be regenerated this turn.", 'Instant', 2),
  card('outburst', 'Hordeling Outburst', 'Create three 1/1 red Goblin creature tokens.', 'Sorcery', 3),
  card('fodder', 'Dragon Fodder', 'Create two 1/1 red Goblin creature tokens.', 'Sorcery', 2),
  card('krenko', 'Krenko, Mob Boss', '{T}: Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control.', 'Legendary Creature — Goblin Warrior', 4),
  card('divination', 'Divination', 'Draw two cards.', 'Sorcery', 3),
  card('opt', 'Opt', 'Scry 1. Draw a card.', 'Instant', 1),
  card('bears', 'Grizzly Bears', '', 'Creature — Bear', 2),
  card('a', 'Filler A', 'Target creature gets +1/+1 until end of turn.', 'Instant', 1),
  card('b', 'Filler B', 'Target creature gets +2/+0 until end of turn.', 'Instant', 1),
  card('c', 'Filler C', 'Tap target creature.', 'Instant', 1),
]
const index = buildTextIndex(pool)
const names = (oracleId: string) => findSimilarByText(index, oracleId).map((m) => m.name)

describe('findSimilarByText', () => {
  it('finds the cards that do the same thing first', () => {
    expect(names('bolt').slice(0, 3)).toEqual(expect.arrayContaining(['Shock', 'Chain Lightning', 'Incinerate']))
    expect(names('outburst')[0]).toBe('Dragon Fodder')
    expect(names('outburst')).toContain('Krenko, Mob Boss')
    expect(names('divination')[0]).toBe('Opt')
  })

  it('scores a card that does the same job well above one that merely shares a word', () => {
    const bolt = findSimilarByText(index, 'bolt')
    const score = (name: string) => bolt.find((m) => m.name === name)?.score ?? 0
    expect(score('Shock')).toBeGreaterThan(0.3)
    // "Tap target creature" shares only "target" with Bolt.
    expect(score('Shock')).toBeGreaterThan(score('Filler C') * 2)
    expect(names('bolt')).not.toContain('Hordeling Outburst')
  })

  it('never returns the card itself, and nothing for a card with no rules text', () => {
    expect(names('bolt')).not.toContain('Lightning Bolt')
    expect(findSimilarByText(index, 'bears')).toEqual([])
    expect(findSimilarByText(index, 'missing')).toEqual([])
  })

  it('keeps scores between 0 and 1, best first', () => {
    const scores = findSimilarByText(index, 'bolt').map((m) => m.score)
    expect(scores.every((s) => s > 0 && s <= 1)).toBe(true)
    expect([...scores].sort((a, b) => b - a)).toEqual(scores)
  })
})
