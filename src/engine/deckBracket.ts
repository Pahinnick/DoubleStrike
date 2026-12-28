// Estimates a Commander deck's bracket (Wizards' 1–5 power scale). Game Changers come from the
// official list in gameChangers.ts; two-card combos come from Commander Spellbook's
// /estimate-bracket endpoint, and so do mass land denial and extra turns, after a check against the
// reviewed lists in bracketCardLists.ts.
//
// The rules, as of the December 14, 2026 update:
//   1 Exhibition, 2 Battlecruiser: no Game Changers, two-card combos, mass land denial or intent to
//     take more than one extra turn.
//   3 Clash: up to 3 Game Changers, none of them fast mana; otherwise the same as 1–2.
//   4 High-Power: up to 6 Game Changers (at most 3 fast mana); combos and extra turns allowed; still
//     no mass land denial.
//   5 Unlimited: no restrictions (the old brackets 4 and 5 merged).
// The cards alone can't tell bracket 1 from 2 (that's about the deck's theme and intent), so the
// answer is the lowest bracket the list is allowed in: 2, 3, 4 or 5.

import { isMassLandDenial, isReviewedNotExtraTurn, isReviewedNotMassLandDenial } from './bracketCardLists'
import { findGameChangers } from './gameChangers'

export type BracketNumber = 1 | 2 | 3 | 4 | 5

export const BRACKET_NAMES: Record<BracketNumber, string> = {
  1: 'Exhibition',
  2: 'Battlecruiser',
  3: 'Clash',
  4: 'High-Power',
  5: 'Unlimited',
}

export const MAX_BRACKET_3_GAME_CHANGERS = 3
export const MAX_BRACKET_4_GAME_CHANGERS = 6
export const MAX_BRACKET_4_FAST_MANA = 3
/** Wizards' rule of thumb: more than one extra-turn card means you intend to take several. */
export const MULTIPLE_EXTRA_TURN_CARDS = 2

/** What a decklist contains, as far as bracket rules care. Plain data, so it can be cached. */
export type BracketFacts = {
  gameChangers: string[]
  /** The Game Changers in the Permanent Fast Mana category (also listed in gameChangers). */
  fastManaGameChangers: string[]
  massLandDenial: string[]
  extraTurns: string[]
  /** Each entry is the pieces of one two-card combo, the commander included. */
  twoCardCombos: string[][]
  /** Winning combos that need three pieces. Shown for information; needing three cards doesn't raise the bracket. */
  threeCardCombos: string[][]
  /** Combos that take infinite or repeated extra turns, by card names. */
  extraTurnCombos: string[][]
}

export type BracketEstimate = {
  bracket: BracketNumber
  name: string
  /** Why it landed here, one plain sentence each, most important first. */
  reasons: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function cardName(entry: unknown): string | null {
  if (!isRecord(entry) || !isRecord(entry.card)) return null
  return typeof entry.card.name === 'string' ? entry.card.name : null
}

/** What a combo needs: its cards, then its open requirements ("any Mana Dork"). `count` is how many
 *  cards that is, commander included. */
function comboPieces(combo: Record<string, unknown>): { names: string[]; count: number } {
  let count = 0
  const label = (entry: unknown, name: string) => {
    const quantity = isRecord(entry) && typeof entry.quantity === 'number' ? entry.quantity : 1
    count += quantity
    return quantity > 1 ? `${quantity}× ${name}` : name
  }
  const cards: string[] = []
  for (const use of Array.isArray(combo.uses) ? combo.uses : []) {
    const name = cardName(use)
    if (name) cards.push(label(use, name))
  }
  const open: string[] = []
  for (const need of Array.isArray(combo.requires) ? combo.requires : []) {
    const template = isRecord(need) && isRecord(need.template) ? need.template.name : null
    open.push(label(need, typeof template === 'string' ? `any ${template}` : 'another card'))
  }
  return { names: [...unique(cards), ...unique(open)], count }
}

function unique(names: string[]): string[] {
  return [...new Set(names)].sort((a, b) => a.localeCompare(b))
}

/** Sets the Game Changers from the official list (gameChangers.ts) for these card names. Done every
 *  time a bracket is shown, so cached results follow a list update without going online again. */
export function withGameChangers(facts: BracketFacts, cardNames: Iterable<string>): BracketFacts {
  const found = findGameChangers(cardNames)
  return { ...facts, gameChangers: found.all, fastManaGameChangers: found.fastMana }
}

/** Corrects Spellbook's mass land denial and extra turn flags with the reviewed lists
 *  (bracketCardLists.ts). Like withGameChangers, done every time a bracket is shown. */
export function withReviewedCards(facts: BracketFacts, cardNames: Iterable<string>): BracketFacts {
  // A double-faced card can be spelled differently by Spellbook and the deck, so flagged cards keep
  // Spellbook's spelling and the deck only adds the ones it didn't flag.
  const flagged = facts.massLandDenial.filter((name) => !isReviewedNotMassLandDenial(name))
  const fronts = new Set(flagged.map(frontFace))
  const missed = [...cardNames].filter((name) => isMassLandDenial(name) && !fronts.has(frontFace(name)))
  return {
    ...facts,
    massLandDenial: unique([...flagged, ...missed]),
    extraTurns: facts.extraTurns.filter((name) => !isReviewedNotExtraTurn(name)),
  }
}

function frontFace(name: string): string {
  return name.split(' // ')[0].toLowerCase()
}

/** Pulls BracketFacts out of an /estimate-bracket response. Anything malformed is skipped.
 *  Spellbook's own Game Changer flags are kept only as a fallback; see withGameChangers. */
export function parseBracketResponse(raw: unknown): BracketFacts {
  const facts: BracketFacts = { gameChangers: [], fastManaGameChangers: [], massLandDenial: [], extraTurns: [], twoCardCombos: [], threeCardCombos: [], extraTurnCombos: [] }
  if (!isRecord(raw)) throw new Error('Unexpected bracket response')

  for (const entry of Array.isArray(raw.cards) ? raw.cards : []) {
    const name = cardName(entry)
    if (!name || !isRecord(entry)) continue
    if (entry.gameChanger === true) facts.gameChangers.push(name)
    if (entry.massLandDenial === true) facts.massLandDenial.push(name)
    if (entry.extraTurn === true) facts.extraTurns.push(name)
  }

  for (const entry of Array.isArray(raw.combos) ? raw.combos : []) {
    if (!isRecord(entry) || !isRecord(entry.combo)) continue
    const { names, count } = comboPieces(entry.combo)
    if (names.length === 0) continue
    // "relevant" is Spellbook's flag for a combo that actually wins or locks the game, as opposed
    // to, say, an infinite but harmless loop.
    // "arguablyTwoCard" is a two-card combo that needs some setup first, such as Freed from the Real
    // + Sanctum Weaver; the rules make no exception for those. Both flags leave the commander out of
    // the count, so commander + two cards is flagged too: the pieces are counted here as well.
    if (entry.relevant === true) {
      const twoCard = entry.definitelyTwoCard === true || entry.arguablyTwoCard === true
      if (twoCard && count <= 2) facts.twoCardCombos.push(names)
      else if (count === 3) facts.threeCardCombos.push(names)
    }
    if (entry.extraTurn === true) facts.extraTurnCombos.push(names)
  }

  facts.gameChangers = unique(facts.gameChangers)
  facts.massLandDenial = unique(facts.massLandDenial)
  facts.extraTurns = unique(facts.extraTurns)
  return facts
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

export function estimateBracket(facts: BracketFacts): BracketEstimate {
  const gc = facts.gameChangers.length
  const fast = facts.fastManaGameChangers?.length ?? 0
  const extraTurnCards = facts.extraTurns.length

  const unlimited: string[] = []
  if (facts.massLandDenial.length > 0) unlimited.push('Mass land denial')
  if (gc > MAX_BRACKET_4_GAME_CHANGERS) {
    unlimited.push(`${count(gc, 'Game Changer', 'Game Changers')} (bracket 4 allows ${MAX_BRACKET_4_GAME_CHANGERS})`)
  }
  if (fast > MAX_BRACKET_4_FAST_MANA) {
    unlimited.push(`${count(fast, 'fast mana Game Changer', 'fast mana Game Changers')} (bracket 4 allows ${MAX_BRACKET_4_FAST_MANA})`)
  }
  if (unlimited.length > 0) return { bracket: 5, name: BRACKET_NAMES[5], reasons: unlimited }

  const highPower: string[] = []
  if (gc > MAX_BRACKET_3_GAME_CHANGERS) {
    highPower.push(`${count(gc, 'Game Changer', 'Game Changers')} (bracket 3 allows ${MAX_BRACKET_3_GAME_CHANGERS})`)
  }
  if (fast > 0) highPower.push(`${count(fast, 'fast mana Game Changer', 'fast mana Game Changers')} (not allowed in bracket 3)`)
  if (facts.twoCardCombos.length > 0) highPower.push(count(facts.twoCardCombos.length, 'two-card combo', 'two-card combos'))
  if (facts.extraTurnCombos.length > 0) highPower.push('A combo that takes repeated extra turns')
  else if (extraTurnCards >= MULTIPLE_EXTRA_TURN_CARDS) {
    highPower.push(`${count(extraTurnCards, 'extra turn card', 'extra turn cards')} (more than one extra turn)`)
  }
  if (highPower.length > 0) return { bracket: 4, name: BRACKET_NAMES[4], reasons: highPower }

  if (gc > 0) return { bracket: 3, name: BRACKET_NAMES[3], reasons: [count(gc, 'Game Changer', 'Game Changers')] }

  return { bracket: 2, name: BRACKET_NAMES[2], reasons: ['No Game Changers, two-card combos, mass land denial or repeated extra turns'] }
}

/** The tooltip text for a deck's bracket badge: the verdict, then what was found. */
export function describeBracket(estimate: BracketEstimate, facts: BracketFacts): string {
  const lines = [`Bracket ${estimate.bracket} (${estimate.name}) or higher: ${estimate.reasons.join('; ')}.`]
  if (facts.gameChangers.length > 0) lines.push(`Game Changers: ${facts.gameChangers.join(', ')}`)
  if ((facts.fastManaGameChangers?.length ?? 0) > 0) lines.push(`Fast mana: ${facts.fastManaGameChangers.join(', ')}`)
  if (facts.massLandDenial.length > 0) lines.push(`Mass land denial: ${facts.massLandDenial.join(', ')}`)
  if (facts.extraTurns.length > 0) lines.push(`Extra turns: ${facts.extraTurns.join(', ')}`)
  for (const combo of facts.twoCardCombos) lines.push(`Combo: ${combo.join(' + ')}`)
  for (const combo of facts.extraTurnCombos) lines.push(`Extra turn combo: ${combo.join(' + ')}`)
  if (estimate.bracket === 2) lines.push('Bracket 1 is for theme decks built to be weaker on purpose; that part is up to you.')
  return lines.join('\n')
}
