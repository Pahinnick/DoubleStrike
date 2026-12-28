import { describe, expect, it } from 'vitest'
import { describeBracket, estimateBracket, parseBracketResponse, withGameChangers, withReviewedCards, type BracketFacts } from './deckBracket'
import { GAME_CHANGER_COUNT, findGameChangers } from './gameChangers'

const none: BracketFacts = { gameChangers: [], fastManaGameChangers: [], massLandDenial: [], extraTurns: [], twoCardCombos: [], threeCardCombos: [], extraTurnCombos: [] }

function card(name: string, flags: { gameChanger?: boolean; massLandDenial?: boolean; extraTurn?: boolean } = {}) {
  return { card: { name }, quantity: 1, gameChanger: false, massLandDenial: false, extraTurn: false, ...flags }
}

describe('parseBracketResponse', () => {
  it('collects flagged cards and two-card combos that matter', () => {
    const facts = parseBracketResponse({
      bracketTag: 'R',
      cards: [
        card('Rhystic Study', { gameChanger: true }),
        card('Armageddon', { massLandDenial: true }),
        card('Time Warp', { extraTurn: true }),
        card('Sol Ring'),
      ],
      combos: [
        {
          combo: { uses: [{ card: { name: "Thassa's Oracle" } }, { card: { name: 'Demonic Consultation' } }] },
          definitelyTwoCard: true,
          relevant: true,
          extraTurn: false,
        },
        // Harmless loop: two cards, but it doesn't win anything.
        {
          combo: { uses: [{ card: { name: 'A' } }, { card: { name: 'B' } }] },
          definitelyTwoCard: true,
          relevant: false,
          extraTurn: false,
        },
      ],
    })
    expect(facts.gameChangers).toEqual(['Rhystic Study'])
    expect(facts.massLandDenial).toEqual(['Armageddon'])
    expect(facts.extraTurns).toEqual(['Time Warp'])
    expect(facts.twoCardCombos).toEqual([['Demonic Consultation', "Thassa's Oracle"]])
  })

  it('counts the commander and open requirements as combo pieces', () => {
    // Spellbook flags all of these as two-card because it leaves the commander out.
    const combo = (cards: string[], requires: string[] = []) => ({
      combo: {
        uses: cards.map((name) => ({ card: { name }, quantity: 1 })),
        requires: requires.map((name) => ({ template: { name }, quantity: 1 })),
      },
      definitelyTwoCard: true,
      relevant: true,
      extraTurn: false,
    })
    const facts = parseBracketResponse({
      cards: [],
      combos: [
        combo(['Krenko, Mob Boss', "Pemmin's Aura", 'Phyrexian Altar']),
        combo(['Kinnan, Bonder Prodigy', 'Freed from the Real'], ['Mana Dork']),
        combo(['Kinnan, Bonder Prodigy', 'Basalt Monolith']),
      ],
    })
    expect(facts.twoCardCombos).toEqual([['Basalt Monolith', 'Kinnan, Bonder Prodigy']])
    expect(facts.threeCardCombos).toEqual([
      ['Krenko, Mob Boss', "Pemmin's Aura", 'Phyrexian Altar'],
      ['Freed from the Real', 'Kinnan, Bonder Prodigy', 'any Mana Dork'],
    ])
    expect(estimateBracket({ ...none, threeCardCombos: facts.threeCardCombos }).bracket).toBe(2)
  })

  it('counts two-card combos that need setup', () => {
    const combo = (cards: string[], flags: object) => ({
      combo: { uses: cards.map((name) => ({ card: { name }, quantity: 1 })), requires: [] },
      definitelyTwoCard: false,
      relevant: true,
      extraTurn: false,
      ...flags,
    })
    const facts = parseBracketResponse({
      cards: [],
      combos: [
        combo(['Sanctum Weaver', 'Freed from the Real'], { arguablyTwoCard: true }),
        combo(['Commander', 'Piece A', 'Piece B'], { arguablyTwoCard: true }),
        combo(['Not', 'Flagged'], { arguablyTwoCard: false }),
      ],
    })
    expect(facts.twoCardCombos).toEqual([['Freed from the Real', 'Sanctum Weaver']])
    expect(estimateBracket(facts).bracket).toBe(4)
  })

  it('rejects a response that is not an object', () => {
    expect(() => parseBracketResponse('nope')).toThrow()
  })
})

describe('Game Changers list (December 14, 2026)', () => {
  it('has all 59 cards', () => {
    expect(GAME_CHANGER_COUNT).toBe(59)
  })

  it('finds new additions, drops removed cards and spots fast mana', () => {
    const found = findGameChangers(['Griselbrand', 'Mox Opal', 'Consecrated Sphinx', 'Biorhythm', 'Sol Ring', 'gaea’s cradle'])
    expect(found.all).toEqual(["Gaea's Cradle", 'Griselbrand', 'Mox Opal'])
    expect(found.fastMana).toEqual(["Gaea's Cradle", 'Mox Opal'])
  })

  it('matches either face of a double-faced card', () => {
    expect(findGameChangers(['Displacer Kitten // Something']).all).toEqual(['Displacer Kitten'])
  })

  it("replaces Spellbook's Game Changer flags with the official list", () => {
    const facts = withGameChangers({ ...none, gameChangers: ['Consecrated Sphinx'] }, ['Consecrated Sphinx', 'Entomb'])
    expect(facts.gameChangers).toEqual(['Entomb'])
  })
})

describe('withReviewedCards', () => {
  it('drops tagged cards that are not really mass land denial', () => {
    const tagged = ['Gilt-Leaf Archdruid', 'Liliana of the Veil', 'Razing Snidd']
    const facts = withReviewedCards({ ...none, massLandDenial: tagged }, tagged)
    expect(facts.massLandDenial).toEqual([])
    expect(estimateBracket(facts).bracket).toBe(2)
  })

  it('keeps the real ones, flagged or not, once each', () => {
    const facts = withReviewedCards({ ...none, massLandDenial: ['Boom // Bust', 'Armageddon'] }, ['Boom // Bust', 'Armageddon', 'Winter Orb', 'Forest'])
    expect(facts.massLandDenial).toContain('Winter Orb')
    expect(facts.massLandDenial.filter((n) => n === 'Armageddon')).toHaveLength(1)
    expect(facts.massLandDenial).not.toContain('Forest')
    expect(estimateBracket(facts).bracket).toBe(5)
  })

  it('counts a newly tagged card nobody has reviewed yet', () => {
    expect(withReviewedCards({ ...none, massLandDenial: ['Brand New Armageddon'] }, []).massLandDenial).toEqual(['Brand New Armageddon'])
  })

  it('ignores turns that go to an opponent or repay a skipped one', () => {
    const facts = withReviewedCards({ ...none, extraTurns: ['Emrakul, the Promised End', 'Perch Protection', 'Time Warp'] }, [])
    expect(facts.extraTurns).toEqual(['Time Warp'])
    expect(estimateBracket(facts).bracket).toBe(2)
  })
})

describe('estimateBracket', () => {
  const gcs = (n: number) => Array.from({ length: n }, (_, i) => `GC${i}`)

  it('is bracket 2 (Battlecruiser) with nothing restricted', () => {
    expect(estimateBracket(none)).toMatchObject({ bracket: 2, name: 'Battlecruiser' })
  })

  it('is bracket 3 (Clash) with up to three Game Changers that are not fast mana', () => {
    expect(estimateBracket({ ...none, gameChangers: gcs(3) })).toMatchObject({ bracket: 3, name: 'Clash' })
  })

  it('is bracket 4 with a two-card combo, fast mana, 4–6 Game Changers or more than one extra turn', () => {
    expect(estimateBracket({ ...none, twoCardCombos: [['A', 'B']] }).bracket).toBe(4)
    expect(estimateBracket({ ...none, gameChangers: ['Mox Opal'], fastManaGameChangers: ['Mox Opal'] }).bracket).toBe(4)
    expect(estimateBracket({ ...none, gameChangers: gcs(4) }).bracket).toBe(4)
    expect(estimateBracket({ ...none, gameChangers: gcs(6) }).bracket).toBe(4)
    expect(estimateBracket({ ...none, extraTurns: ['Time Warp', 'Temporal Manipulation'] }).bracket).toBe(4)
    expect(estimateBracket({ ...none, extraTurnCombos: [['A', 'B']] }).name).toBe('High-Power')
  })

  it('is bracket 5 with mass land denial, 7+ Game Changers or 4+ fast mana', () => {
    expect(estimateBracket({ ...none, massLandDenial: ['Armageddon'] }).bracket).toBe(5)
    expect(estimateBracket({ ...none, gameChangers: gcs(7) }).bracket).toBe(5)
    const fast = ['Mox Opal', 'Mox Amber', 'Mana Vault', 'Grim Monolith']
    expect(estimateBracket({ ...none, gameChangers: fast, fastManaGameChangers: fast })).toMatchObject({ bracket: 5, name: 'Unlimited' })
  })

  it('lets a single extra turn card through', () => {
    expect(estimateBracket({ ...none, extraTurns: ['Time Warp'] }).bracket).toBe(2)
  })

  it('names what it found in the description', () => {
    const facts = { ...none, gameChangers: ['Rhystic Study'] }
    const text = describeBracket(estimateBracket(facts), facts)
    expect(text).toContain('Bracket 3 (Clash)')
    expect(text).toContain('Game Changers: Rhystic Study')
  })
})
