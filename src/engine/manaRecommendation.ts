import { WUBRG, type Color } from '../utils/colors'

export type CardCostEntry = { name: string; manaCost: string; cmc: number; quantity: number }

/** Quantity-weighted average mana value across nonland entries, 0 if there are none. */
export function averageManaValue(entries: Pick<CardCostEntry, 'cmc' | 'quantity'>[]): number {
  const totalQty = entries.reduce((sum, e) => sum + e.quantity, 0)
  if (totalQty === 0) return 0
  const weightedSum = entries.reduce((sum, e) => sum + e.cmc * e.quantity, 0)
  return weightedSum / totalQty
}

/**
 * Recommended land count from Frank Karsten's published regression formulas, which come from
 * simulating real games rather than from a single "lands by turn N" check.
 *
 * Commander (99+ cards): 31.42 + 3.13 × average mana value − 0.28 × cheap ramp/draw pieces, e.g.
 * 3.0 average and 10 ramp pieces → 31.42 + 9.39 − 2.80 ≈ 38. Smaller decks use his 60-card formula,
 * 19.59 + 1.90 × average mana value, scaled to the deck size (40 cards at 3.0 → 17, the usual
 * Limited count); its ramp term is left out, since that one was only fitted for Commander.
 *
 * Replaces an earlier home-made model that solved for "at least N mana sources by turn N", with
 * N the average mana value and every rock or dork counted as a land the moment it was drawn. That
 * was far too lenient: it called 30 lands an 80% land-drop deck. See landDropOdds for the honest
 * per-turn odds shown beside this number.
 */
export function recommendTotalLands(avgNonlandCmc: number, deckSize: number, rampPieces = 0): number {
  if (deckSize <= 0) return 0
  const lands = deckSize >= 99 ? 31.42 + 3.13 * avgNonlandCmc - 0.28 * rampPieces : ((19.59 + 1.9 * avgNonlandCmc) * deckSize) / 60
  return Math.max(0, Math.min(deckSize, Math.round(lands)))
}

/**
 * Odds of playing a land on every turn from 1 through `turns`: on the play (7 cards, first draw on
 * turn 2), lands only — a rock or dork is extra mana, not a land drop — with one mulligan of an
 * opening seven holding 0–1 or 6–7 lands (Commander's free mulligan, so the new hand is seven
 * cards too). Exact, by tracking how many lands have been seen after each draw.
 */
export function landDropOdds(deckSize: number, lands: number, turns: number): number {
  if (deckSize < 7 || lands <= 0) return 0
  const opening = (k: number) => (choose(lands, k) * choose(deckSize - lands, 7 - k)) / choose(deckSize, 7)
  const oddsFromHand = (landsInHand: number) => {
    let dist = new Map<number, number>([[landsInHand, 1]])
    let seen = 7
    for (let turn = 1; turn <= turns; turn++) {
      if (turn > 1) {
        const next = new Map<number, number>()
        const remaining = deckSize - seen
        for (const [k, p] of dist) {
          const landsLeft = lands - k
          if (landsLeft > 0) next.set(k + 1, (next.get(k + 1) ?? 0) + (p * landsLeft) / remaining)
          if (remaining - landsLeft > 0) next.set(k, (next.get(k) ?? 0) + (p * (remaining - landsLeft)) / remaining)
        }
        dist = next
        seen++
      }
      for (const k of [...dist.keys()]) if (k < turn) dist.delete(k)
    }
    return [...dist.values()].reduce((sum, p) => sum + p, 0)
  }
  let keep = 0
  let mulligan = 0
  let anyHand = 0
  for (let k = 0; k <= 7; k++) {
    const p = opening(k)
    const odds = oddsFromHand(k)
    anyHand += p * odds
    if (k >= 2 && k <= 5) keep += p * odds
    else mulligan += p
  }
  return keep + mulligan * anyHand
}

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0
  let result = 1
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i
  return result
}

/**
 * Target *source count* for each of the deck's colors, in proportion to that color's share of
 * colored mana symbols in casting costs — the classic "count your pips" heuristic, e.g. a color
 * with 40% of the deck's colored pips wants sources covering ~40% of `totalLands`.
 *
 * Each color's target is rounded independently and is deliberately allowed to sum to MORE than
 * `totalLands` — a dual land counts fully toward every color it produces (same as
 * `sourceCountForColor`'s real-deck source counting), so hitting two colors' targets at once
 * often takes far fewer than target(colorA) + target(colorB) physical lands. `totalLands` itself
 * (see `recommendTotalLands`) already covers *how many lands total* for reliably hitting land
 * drops, independent of color — that number doesn't shrink just because duals make individual
 * colors "efficient" to cover; you still want to actually draw that many lands. This function
 * only answers "of those lands, how many should be able to produce each color," which a real
 * manabase can satisfy with overlapping (dual) sources rather than disjoint ones.
 *
 * (Earlier version forced these to sum exactly to totalLands via largest-remainder rounding,
 * treating each color as a separate non-overlapping slot — that's what made the "Suggested"
 * numbers read as if you needed close to double totalLands once dual-heavy fixing was in the
 * picture. This version's numbers are now directly comparable to `sourceCountsByColor`'s real
 * per-color counts, which have always legitimately double-counted duals the same way.)
 */
export function splitLandsByColorNeed(
  totalLands: number,
  pipTotals: Partial<Record<Color, number>>,
): Partial<Record<Color, number>> {
  const colors = WUBRG.filter((c) => (pipTotals[c] ?? 0) > 0)
  const totalPips = colors.reduce((sum, c) => sum + (pipTotals[c] ?? 0), 0)
  if (totalPips === 0 || totalLands <= 0) return {}

  const result: Partial<Record<Color, number>> = {}
  for (const color of colors) {
    result[color] = Math.round((totalLands * (pipTotals[color] ?? 0)) / totalPips)
  }
  return result
}

export type CoverageVerdict = 'low' | 'good' | 'high'

// A dual land legitimately counts toward more than one color's target (see splitLandsByColorNeed's
// doc comment), so "current" routinely and correctly overshoots "suggested" — that's not a problem
// worth flagging. These bands only need to catch a genuine shortfall or a genuine glut.
const LOW_RATIO = 0.85
const HIGH_RATIO = 1.4

/**
 * Buckets an actual source/land count against its suggested target into a plain-language verdict
 * instead of leaving players to eyeball two numbers side by side. Comparing the raw numbers reads
 * as broken once dual lands are in the mix — "Current: 27" next to "Suggested: 19" looks like a
 * bug even though it's the correct, expected result of overlapping color coverage. A qualitative
 * verdict sidesteps that entirely: it never asks the player to reconcile numbers that were never
 * meant to match.
 */
export function evaluateCoverage(actual: number, suggested: number): CoverageVerdict {
  if (suggested <= 0) return 'good'
  const ratio = actual / suggested
  if (ratio < LOW_RATIO) return 'low'
  if (ratio > HIGH_RATIO) return 'high'
  return 'good'
}

export type LandCountCheck = { verdict: 'short' | 'on-track' | 'extra'; by: number }

/**
 * The land total against the recommendation. Deliberately much stricter than evaluateCoverage:
 * that one's loose bands exist because dual lands make per-color counts overlap, but a total has
 * no overlap — 38 lands against a target of 43 is simply five short, and evaluateCoverage's 15%
 * slack called it "on track". One under counts as on track (the target is the smallest count that
 * clears the odds, so one under is just under it), and up to three over is a reasonable cushion.
 */
export function checkLandCount(actual: number, recommended: number): LandCountCheck {
  const diff = actual - recommended
  if (diff < -1) return { verdict: 'short', by: -diff }
  if (diff > 3) return { verdict: 'extra', by: diff }
  return { verdict: 'on-track', by: 0 }
}
