/**
 * "Similar cards" by what a card *does* — the approach of MTGSimilar / MTG Replace / AetherSearch:
 * compare rules text, not tags or popularity.
 *
 * Each card's Oracle text is normalised (reminder text dropped, the card's own name replaced by
 * `~`, so "Krenko deals 2 damage" reads like "Shock deals 2 damage"), split into words and
 * two-word phrases, and weighted TF-IDF style: a phrase few cards have ("red goblin") counts for
 * far more than one nearly every card has ("target creature"). Two cards' similarity is the cosine
 * of their weighted term vectors, nudged up a little for a shared card type and a close mana value
 * so like replaces like.
 *
 * Pure and synchronous; the corpus comes from Scryfall's Oracle Cards bulk file (see
 * storage/cardTextIndex.ts). Built from typed arrays: ~30k cards × ~50 terms each would cost well
 * over 100 MB as one Map per card.
 */

/** One card in the corpus, trimmed to what comparing needs. */
export type TextCard = {
  oracleId: string
  name: string
  /** Every face's Oracle text, joined. */
  text: string
  typeLine: string
  cmc: number
}

export type TextIndex = {
  cards: TextCard[]
  /** Card i's terms are termIds/weights[offsets[i] .. offsets[i+1]) — unit length, so a dot
   *  product of two cards is their cosine. */
  offsets: Int32Array
  termIds: Int32Array
  weights: Float32Array
  /** Per term id: the cards containing it, and that term's weight in each. */
  postingCards: Int32Array[]
  postingWeights: Float32Array[]
  byOracleId: Map<string, number>
}

export type TextMatch = {
  oracleId: string
  name: string
  /** 0–1: text cosine plus the small type / mana value nudges, capped at 1. */
  score: number
}

// Words so common in rules text that alone they say nothing about what a card does.
const STOPWORDS = new Set(
  'a an the of to and or is are be it its this that you your on in at for with from as by if then than each any may'.split(' '),
)

/** The parts of a card's own name its text refers to it by: each face, and the short form before
 *  a comma ("Krenko" for "Krenko, Mob Boss"). Longest first, so a full name is replaced before its
 *  short form could split it. */
function selfNames(name: string): string[] {
  const parts = new Set<string>()
  for (const face of name.split(' // ')) {
    parts.add(face)
    const short = face.split(',')[0]
    if (short.length >= 3) parts.add(short)
  }
  return [...parts].sort((a, b) => b.length - a.length)
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Lowercased, reminder text gone, self-references as `~`, punctuation spaced out. */
export function normalizeOracleText(text: string, name: string): string {
  let out = text.replace(/\([^)]*\)/g, ' ')
  for (const self of selfNames(name)) out = out.replace(new RegExp(escapeRegExp(self), 'gi'), '~')
  return out
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z0-9{}/+\-~'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Words (stopwords dropped) plus every two-word phrase (stopwords kept — "of target" and
 *  "your library" carry meaning together). */
export function textTerms(normalized: string): string[] {
  const words = normalized.split(' ').filter(Boolean)
  const terms: string[] = []
  for (let i = 0; i < words.length; i++) {
    if (!STOPWORDS.has(words[i])) terms.push(words[i])
    if (i + 1 < words.length) terms.push(`${words[i]} ${words[i + 1]}`)
  }
  return terms
}

/** Card types that matter for "does the same job" — supertypes like Legendary don't. */
const CARD_TYPES = ['Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Planeswalker', 'Land', 'Battle']

function cardTypeMask(typeLine: string): number {
  const front = typeLine.split(' // ')[0]
  let mask = 0
  CARD_TYPES.forEach((type, bit) => {
    if (front.includes(type)) mask |= 1 << bit
  })
  return mask
}

/** Builds the weighted vectors and term postings for the whole corpus (a second or two for every card). */
export function buildTextIndex(cards: TextCard[]): TextIndex {
  // Pass 1: each card's term counts (as term ids) and every term's document frequency.
  const termIdOf = new Map<string, number>()
  const docFreq: number[] = []
  const perCard: Map<number, number>[] = cards.map((card) => {
    const counts = new Map<number, number>()
    for (const term of textTerms(normalizeOracleText(card.text, card.name))) {
      let id = termIdOf.get(term)
      if (id === undefined) {
        id = docFreq.length
        termIdOf.set(term, id)
        docFreq.push(0)
      }
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    for (const id of counts.keys()) docFreq[id] += 1
    return counts
  })

  // Pass 2: TF-IDF weights, unit-normalised, packed flat. A term on just one card links it to
  // nothing; one on most cards links it to everything — both are dropped.
  const n = cards.length
  const offsets = new Int32Array(n + 1)
  const ids: number[] = []
  const ws: number[] = []
  const postingCount = new Int32Array(docFreq.length)
  perCard.forEach((counts, i) => {
    offsets[i] = ids.length
    const start = ids.length
    let norm = 0
    for (const [id, count] of counts) {
      const df = docFreq[id]
      if (df < 2 || df > n * 0.5) continue
      const weight = (1 + Math.log(count)) * Math.log(n / df)
      ids.push(id)
      ws.push(weight)
      norm += weight * weight
    }
    norm = Math.sqrt(norm) || 1
    for (let k = start; k < ws.length; k++) {
      ws[k] /= norm
      postingCount[ids[k]] += 1
    }
  })
  offsets[n] = ids.length
  const termIds = Int32Array.from(ids)
  const weights = Float32Array.from(ws)

  // Pass 3: postings — for each term, which cards have it and at what weight.
  const postingCards = Array.from(postingCount, (count) => new Int32Array(count))
  const postingWeights = Array.from(postingCount, (count) => new Float32Array(count))
  const fill = new Int32Array(docFreq.length)
  for (let i = 0; i < n; i++) {
    for (let k = offsets[i]; k < offsets[i + 1]; k++) {
      const id = termIds[k]
      postingCards[id][fill[id]] = i
      postingWeights[id][fill[id]] = weights[k]
      fill[id] += 1
    }
  }

  return { cards, offsets, termIds, weights, postingCards, postingWeights, byOracleId: new Map(cards.map((card, i) => [card.oracleId, i])) }
}

const TYPE_BONUS = 0.08
const CMC_BONUS = 0.05

/**
 * The cards whose rules text reads most like this one's, best first. Cards sharing no meaningful
 * text with it aren't considered at all. Empty for a card with no rules text (a vanilla creature).
 */
export function findSimilarByText(index: TextIndex, oracleId: string, limit = 75): TextMatch[] {
  const self = index.byOracleId.get(oracleId)
  if (self === undefined || index.offsets[self] === index.offsets[self + 1]) return []

  const dots = new Map<number, number>()
  for (let k = index.offsets[self]; k < index.offsets[self + 1]; k++) {
    const id = index.termIds[k]
    const queryWeight = index.weights[k]
    const cardsWith = index.postingCards[id]
    const weightsIn = index.postingWeights[id]
    for (let p = 0; p < cardsWith.length; p++) {
      const i = cardsWith[p]
      if (i !== self) dots.set(i, (dots.get(i) ?? 0) + queryWeight * weightsIn[p])
    }
  }

  const selfCard = index.cards[self]
  const selfTypes = cardTypeMask(selfCard.typeLine)
  const ranked: { i: number; raw: number }[] = []
  for (const [i, dot] of dots) {
    const card = index.cards[i]
    // Same name, different Oracle entry (an Alchemy rebalance): a duplicate, not a suggestion.
    if (card.name === selfCard.name || card.name === `A-${selfCard.name}`) continue
    const sharesType = (cardTypeMask(card.typeLine) & selfTypes) !== 0
    const cmcCloseness = 1 / (1 + Math.abs(card.cmc - selfCard.cmc))
    ranked.push({ i, raw: dot + (sharesType ? TYPE_BONUS : 0) + CMC_BONUS * cmcCloseness })
  }
  // Ranked on the uncapped score: identical text with the same type *and* mana value must still
  // beat identical text at a different cost, though both show as 100%.
  return ranked
    .sort((a, b) => b.raw - a.raw)
    .slice(0, limit)
    .map(({ i, raw }) => ({ oracleId: index.cards[i].oracleId, name: index.cards[i].name, score: Math.min(1, raw) }))
}
