import { useMemo } from 'react'
import type { CastabilityResult } from '../engine/castability'
import { isLandCard } from '../engine/cardTypes'
import { simulateCastability, type RampPiece } from '../engine/castSimulation'
import { parseManaCost, pipShapeKey } from '../engine/manaCost'
import { deriveManaBase, landsFromOverride } from '../engine/manaSources'
import type { CardSnapshot } from '../storage/cardCache'
import type { Deck } from '../state/types'
import type { Color } from '../utils/colors'

/**
 * A mana rock or mana dork: an artifact or creature that taps for mana itself (non-empty
 * produced_mana). Deliberately excludes other card types that carry produced_mana — instants/
 * sorceries are one-shot bursts (e.g. An Offer You Can't Refuse), not repeatable sources, and
 * enchantment-based ramp is rare enough to keep out of scope.
 */
export function isRampSource(snapshot: CardSnapshot): boolean {
  if (isLandCard(snapshot) || (snapshot.produced_mana?.length ?? 0) === 0) return false
  return snapshot.type_line.includes('Artifact') || snapshot.type_line.includes('Creature')
}

/** The castability key for a card's cost, for looking it up in useDeckCastability's map. */
export function castabilityKey(snapshot: CardSnapshot): string {
  return pipShapeKey(parseManaCost(snapshot.mana_cost))
}

// The stats panel and the deck grid both want these numbers for the same deck; the simulation
// takes a moment, so the last result is kept and handed to whichever asks second.
let lastRun: { key: string; result: Map<string, CastabilityResult> } | undefined

/**
 * Average castable turn for every nonland cost in the deck (sideboard included, judged against
 * the mainboard's mana), keyed by cost shape — see castabilityKey. From simulated goldfish games
 * (engine/castSimulation.ts) using the mainboard's lands, or the manual mana-base override's
 * counts when one is set, and its rocks and dorks.
 */
export function useDeckCastability(deck: Deck, snapshots: Map<string, CardSnapshot>): Map<string, CastabilityResult> {
  return useMemo(() => {
    const mainboard = deck.cards.filter((c) => c.board === 'mainboard' && !c.isToken)
    const deckSize = mainboard.reduce((sum, c) => sum + c.quantity, 0)
    const lands: { quantity: number; producedMana: Color[] }[] = []
    const ramp: RampPiece[] = []
    for (const deckCard of mainboard) {
      const snapshot = snapshots.get(deckCard.scryfallId)
      if (!snapshot) continue
      if (isLandCard(snapshot)) lands.push({ quantity: deckCard.quantity, producedMana: (snapshot.produced_mana ?? []) as Color[] })
      else if (isRampSource(snapshot))
        ramp.push({ quantity: deckCard.quantity, cost: parseManaCost(snapshot.mana_cost), colors: (snapshot.produced_mana ?? []) as Color[] })
    }
    const costs = deck.cards
      .filter((c) => !c.isToken)
      .map((c) => snapshots.get(c.scryfallId))
      .filter((s): s is CardSnapshot => !!s && !isLandCard(s))
      .map((s) => parseManaCost(s.mana_cost))
    if (deckSize === 0 || costs.length === 0) return new Map()

    const override = deck.manaBaseOverride
    const landList = override ? landsFromOverride(override.totalLands, override.sourceCounts) : deriveManaBase(lands).lands
    const key = JSON.stringify([deckSize, landList, ramp, [...new Set(costs.map(pipShapeKey))].sort()])
    if (lastRun?.key === key) return lastRun.result
    const result = simulateCastability(costs, landList, ramp, deckSize)
    lastRun = { key, result }
    return result
  }, [deck.cards, deck.manaBaseOverride, snapshots])
}
