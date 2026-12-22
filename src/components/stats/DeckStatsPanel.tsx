import { useMemo, useState, type ReactNode } from 'react'
import { isLandCard } from '../../engine/cardTypes'
import { isRampSource, useDeckCastability } from '../../hooks/useDeckCastability'
import { computeColorPipTotals, computeManaCurve } from '../../engine/deckStats'
import { averageManaValue, landDropOdds, recommendTotalLands, splitLandsByColorNeed } from '../../engine/manaRecommendation'
import { deriveManaBase, manaBaseFromOverride, type DeckLandInput } from '../../engine/manaSources'
import { useCardSnapshots } from '../../hooks/useCardSnapshots'
import { useCheapestPrices } from '../../hooks/useCheapestPrices'
import { useSaltScores } from '../../hooks/useSaltScores'
import { useDeck } from '../../state/DeckContext'
import { useOpenDeckBracket } from '../../hooks/useDeckBrackets'
import { useProfiles } from '../../state/ProfileContext'
import type { ManaBaseOverride } from '../../state/types'
import { snapshotOracleId, type CardSnapshot } from '../../storage/cardCache'
import type { Color } from '../../utils/colors'
import { cheapestDeckTotal, formatUsd, getCardUsdPrice } from '../../utils/price'
import AvgTurnTable from './AvgTurnTable'
import BracketSummary from './BracketSummary'
import { CollapsibleHeading, useSectionCollapsed } from './collapsibleSection'
import ColorPieChart from './ColorPieChart'
import LegalityBanner from './LegalityBanner'
import ManaBaseControls from './ManaBaseControls'
import ManaCurveChart from './ManaCurveChart'
import RampSources, { type RampEntry } from './RampSources'
import './stats.css'

type Props = {
  expanded: boolean
  onExpand: () => void
  onCollapse: () => void
}

/** One foldable box in the panel: a heading that hides or shows what's under it. */
function StatsSection({
  id,
  title,
  className = 'stats-section',
  tutorialId,
  children,
}: {
  id: string
  title: string
  className?: string
  tutorialId?: string
  children: ReactNode
}) {
  const [collapsed, toggle] = useSectionCollapsed(id)
  return (
    <div className={`${className}${collapsed ? ' is-collapsed' : ''}`} data-tutorial-id={tutorialId}>
      <CollapsibleHeading collapsed={collapsed} onToggle={toggle}>
        {title}
      </CollapsibleHeading>
      {!collapsed && children}
    </div>
  )
}

function isLand(snapshot: CardSnapshot): boolean {
  return isLandCard(snapshot)
}

function DeckStatsPanel({ expanded, onExpand, onCollapse }: Props) {
  const { deck, dispatch } = useDeck()
  // Snapshots cover every board (not just mainboard) so legality checks can
  // flag banned cards sitting in the sideboard or commander slot too.
  const allUniqueIds = useMemo(() => [...new Set(deck.cards.map((c) => c.scryfallId))], [deck.cards])
  const [snapshots, refreshSnapshots] = useCardSnapshots(allUniqueIds)
  const { activeProfileId } = useProfiles()
  const bracket = useOpenDeckBracket(activeProfileId, deck, snapshots)
  // Token reference cards sit on the mainboard for visibility but aren't real deck contents —
  // excluded from every stat here the same way they're excluded from legality checking.
  const mainboard = useMemo(() => deck.cards.filter((c) => c.board === 'mainboard' && !c.isToken), [deck.cards])

  const deckSize = mainboard.reduce((sum, c) => sum + c.quantity, 0)

  const priceTotal = useMemo(() => {
    let total = 0
    let priced = 0
    for (const deckCard of mainboard) {
      const snapshot = snapshots.get(deckCard.scryfallId)
      const unit = snapshot ? getCardUsdPrice(snapshot) : undefined
      if (unit === undefined) continue
      total += unit * deckCard.quantity
      priced += deckCard.quantity
    }
    return { total, priced }
  }, [mainboard, snapshots])

  const oracleIds = useMemo(
    () => mainboard.map((c) => snapshots.get(c.scryfallId)).flatMap((s) => (s && snapshotOracleId(s)) || []),
    [mainboard, snapshots],
  )
  const [cheapest, refreshCheapest] = useCheapestPrices(oracleIds)
  // Only once every card is in: a total still missing half the deck would look like a bargain.
  const cheapestTotal = useMemo(() => {
    if (snapshots.size < allUniqueIds.length || oracleIds.some((id) => !cheapest.prices.has(id))) return undefined
    return cheapestDeckTotal(
      mainboard.map((deckCard) => {
        const snapshot = snapshots.get(deckCard.scryfallId)
        const oracleId = snapshot && snapshotOracleId(snapshot)
        return {
          quantity: deckCard.quantity,
          chosen: snapshot && getCardUsdPrice(snapshot),
          cheapest: oracleId ? cheapest.prices.get(oracleId) : undefined,
        }
      }),
    )
  }, [mainboard, snapshots, allUniqueIds, oracleIds, cheapest.prices])

  const cardNames = useMemo(
    () => [...new Set(mainboard.map((c) => snapshots.get(c.scryfallId)?.name).filter((n): n is string => !!n))],
    [mainboard, snapshots],
  )
  const [saltScores, refreshSaltScores] = useSaltScores(cardNames)
  const saltTotal = useMemo(() => {
    let total = 0
    let scored = 0
    for (const deckCard of mainboard) {
      const snapshot = snapshots.get(deckCard.scryfallId)
      const salt = snapshot ? saltScores.get(snapshot.name) : undefined
      if (salt == null) continue
      total += salt * deckCard.quantity
      scored += deckCard.quantity
    }
    return { total, scored }
  }, [mainboard, snapshots, saltScores])

  const autoManaBase = useMemo(() => {
    const lands: DeckLandInput[] = []
    for (const deckCard of mainboard) {
      const snapshot = snapshots.get(deckCard.scryfallId)
      if (snapshot && isLand(snapshot)) {
        lands.push({ quantity: deckCard.quantity, producedMana: (snapshot.produced_mana ?? []) as Color[] })
      }
    }
    return deriveManaBase(lands)
  }, [mainboard, snapshots])

  const manaBase = useMemo(() => {
    if (deck.manaBaseOverride) {
      return manaBaseFromOverride(deck.manaBaseOverride.totalLands, deck.manaBaseOverride.sourceCounts)
    }
    return autoManaBase
  }, [deck.manaBaseOverride, autoManaBase])

  const nonlandEntries = useMemo(() => {
    const entries: { deckCard: (typeof mainboard)[number]; card: CardSnapshot }[] = []
    for (const deckCard of mainboard) {
      const snapshot = snapshots.get(deckCard.scryfallId)
      if (snapshot && !isLand(snapshot)) {
        entries.push({ deckCard, card: snapshot })
      }
    }
    return entries
  }, [mainboard, snapshots])

  const rampEntries: RampEntry[] = useMemo(() => {
    const entries: RampEntry[] = []
    for (const deckCard of mainboard) {
      const snapshot = snapshots.get(deckCard.scryfallId)
      if (snapshot && isRampSource(snapshot)) {
        entries.push({
          name: snapshot.name,
          quantity: deckCard.quantity,
          manaCost: snapshot.mana_cost,
          colors: snapshot.produced_mana ?? [],
        })
      }
    }
    return entries
  }, [mainboard, snapshots])

  const castabilityIndex = useDeckCastability(deck, snapshots)

  const manaCostEntries = useMemo(
    () => nonlandEntries.map((entry) => ({ manaCost: entry.card.mana_cost, cmc: entry.card.cmc, quantity: entry.deckCard.quantity })),
    [nonlandEntries],
  )
  const curveBuckets = useMemo(() => computeManaCurve(manaCostEntries), [manaCostEntries])
  const colorPipTotals = useMemo(() => computeColorPipTotals(manaCostEntries), [manaCostEntries])

  const avgManaValue = useMemo(() => averageManaValue(manaCostEntries), [manaCostEntries])
  const rampPieces = rampEntries.reduce((sum, entry) => sum + entry.quantity, 0)
  const recommendedTotalLands = useMemo(() => recommendTotalLands(avgManaValue, deckSize, rampPieces), [avgManaValue, deckSize, rampPieces])
  // Odds of a land drop on every turn through turns 3, 4 and 5 with the deck's actual lands.
  const landDropTurns = useMemo(
    () => [3, 4, 5].map((turn) => ({ turn, odds: landDropOdds(deckSize, manaBase.totalLands, turn) })),
    [deckSize, manaBase.totalLands],
  )
  // The suggested total divided across colors by their share of mana symbols, so the per-color
  // numbers always add up to the total — a straight "what should my mana base look like" answer.
  const suggestedLandsByColor = useMemo(
    () => splitLandsByColorNeed(recommendedTotalLands, colorPipTotals),
    [recommendedTotalLands, colorPipTotals],
  )

  function handleOverrideChange(override: ManaBaseOverride | undefined) {
    dispatch({ type: 'SET_MANA_OVERRIDE', override })
  }

  const [refreshing, setRefreshing] = useState(false)

  /** Force re-fetches price/legality (Scryfall) and salt score (EDHREC) for every card in the
   *  deck, bypassing the normal 7-day staleness gate. Exists because a card's very first fetch
   *  can land on a moment where Scryfall/EDHREC just don't have data yet (e.g. a set that only
   *  just released) — that empty result otherwise gets cached and silently sits there for a full
   *  week before the passive staleness check would even consider trying again. */
  async function handleRefreshCardData() {
    if (refreshing) return
    setRefreshing(true)
    try {
      await Promise.all([refreshSnapshots(), refreshSaltScores(), refreshCheapest()])
    } finally {
      setRefreshing(false)
    }
  }

  if (!expanded) {
    return (
      <section className="app-pane stats-pane is-collapsed" aria-label="Deck statistics">
        <button type="button" className="stats-pane__tab" data-tutorial-id="stats-tab" onClick={onExpand} aria-expanded={false}>
          <span className="stats-pane__tab-icon" aria-hidden="true">
            📊
          </span>
          <span className="stats-pane__tab-label">Stats</span>
        </button>
      </section>
    )
  }

  return (
    <section className="app-pane stats-pane" aria-label="Deck statistics">
      <div className="stats-pane__header">
        <h2>Stats</h2>
        <button type="button" className="stats-collapse-toggle" onClick={onCollapse} aria-label="Collapse stats panel">
          Collapse
        </button>
      </div>
      {deckSize === 0 ? (
        <p className="search-status">Add cards to your deck to see stats here.</p>
      ) : (
        <>
          <LegalityBanner cards={deck.cards} snapshots={snapshots} format={deck.format} />
          <div className="stats-price-salt" data-tutorial-id="stats-price-salt">
            <div className="stats-price-salt__stat">
              <span className="stats-price-salt__label">Estimated price</span>
              <span className="stats-price-salt__value">{formatUsd(priceTotal.total)}</span>
              <span
                className="stats-price-salt__cheapest"
                title="What this deck would cost with every card in its cheapest paper printing, instead of the art you picked"
              >
                {cheapestTotal !== undefined ? (
                  <>
                    <strong>{formatUsd(cheapestTotal)}</strong> with cheapest prints
                  </>
                ) : cheapest.loading || snapshots.size < allUniqueIds.length ? (
                  'Finding cheapest prints…'
                ) : (
                  'Cheapest prints unavailable'
                )}
              </span>
              {priceTotal.priced < deckSize && (
                <span className="stats-price-salt__note" title="The art you picked for these has no listed price, so the estimate leaves them out">
                  {deckSize - priceTotal.priced} without price data in this art
                </span>
              )}
            </div>
            <div className="stats-price-salt__stat">
              <span className="stats-price-salt__label">Salt score</span>
              <span className="stats-price-salt__value">🧂 {saltTotal.total.toFixed(1)}</span>
              <span className="stats-price-salt__note">
                {saltTotal.scored}/{deckSize} cards scored
              </span>
            </div>
          </div>
          <button
            type="button"
            className="stats-price-salt__refresh"
            onClick={handleRefreshCardData}
            disabled={refreshing}
            title="Re-fetch price, legality, and salt score for every card in this deck, even if recently cached"
          >
            {refreshing ? 'Refreshing…' : '↻ Refresh card data'}
          </button>
          {bracket && <BracketSummary state={bracket} />}
          <StatsSection id="curve" title="Mana curve" tutorialId="stats-charts">
            <ManaCurveChart buckets={curveBuckets} />
          </StatsSection>
          <StatsSection id="colors" title="Colors">
            <ColorPieChart totals={colorPipTotals} />
          </StatsSection>
          <ManaBaseControls
            autoManaBase={autoManaBase}
            override={deck.manaBaseOverride}
            onChangeOverride={handleOverrideChange}
            recommendedTotalLands={recommendedTotalLands}
            averageManaValue={avgManaValue}
            rampPieces={rampPieces}
            landDropTurns={landDropTurns}
            suggestedLandsByColor={suggestedLandsByColor}
          />
          <RampSources entries={rampEntries} castabilityIndex={castabilityIndex} />
          <StatsSection id="avg-turn" title="Avg turn castable" className="stats-avg-turn">
            <AvgTurnTable entries={nonlandEntries} castabilityIndex={castabilityIndex} />
          </StatsSection>
        </>
      )}
    </section>
  )
}

export default DeckStatsPanel
