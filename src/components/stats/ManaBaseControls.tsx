import { COLOR_NAMES, WUBRG, type Color } from '../../utils/colors'
import { sourceCountsByColor, type ManaBase } from '../../engine/manaSources'
import { checkLandCount, evaluateCoverage, type CoverageVerdict } from '../../engine/manaRecommendation'
import type { ManaBaseOverride } from '../../state/types'
import HintBubble from '../shared/HintBubble'
import { ManaPip } from '../shared/ManaCost'
import { CollapsibleHeading, useSectionCollapsed } from './collapsibleSection'

type Props = {
  autoManaBase: ManaBase
  override: ManaBaseOverride | undefined
  onChangeOverride: (override: ManaBaseOverride | undefined) => void
  recommendedTotalLands: number
  /** Average mana value of the deck's spells, and its ramp count: the recommendation's inputs. */
  averageManaValue: number
  rampPieces: number
  /** Odds of a land drop on every turn through each turn (see landDropOdds), for the actual lands. */
  landDropTurns: { turn: number; odds: number }[]
  suggestedLandsByColor: Partial<Record<Color, number>>
}

// Plain-language verdicts instead of a "Suggested: N" number next to the player's own count —
// once dual lands are in the mix those two numbers are legitimately allowed to disagree (see
// evaluateCoverage), and asking new players to reconcile them read as a bug in the tool.
const COLOR_VERDICT_TEXT: Record<CoverageVerdict, string> = {
  low: 'Needs more sources',
  good: 'Looks good',
  high: 'Plenty of sources',
}

function ManaBaseControls({
  autoManaBase,
  override,
  onChangeOverride,
  recommendedTotalLands,
  averageManaValue,
  rampPieces,
  landDropTurns,
  suggestedLandsByColor,
}: Props) {
  const isManual = override !== undefined
  const [collapsed, toggleCollapsed] = useSectionCollapsed('mana-base')
  const autoCounts = sourceCountsByColor(autoManaBase, WUBRG)
  const displayCounts = isManual ? override.sourceCounts : autoCounts
  const displayTotalLands = isManual ? override.totalLands : autoManaBase.totalLands

  function currentBase(): ManaBaseOverride {
    return override ?? { totalLands: autoManaBase.totalLands, sourceCounts: autoCounts }
  }

  function toggleManual() {
    onChangeOverride(isManual ? undefined : currentBase())
  }

  function updateCount(color: Color, value: number) {
    const base = currentBase()
    onChangeOverride({ ...base, sourceCounts: { ...base.sourceCounts, [color]: value } })
  }

  function updateTotalLands(value: number) {
    onChangeOverride({ ...currentBase(), totalLands: value })
  }

  const landCheck = recommendedTotalLands > 0 ? checkLandCount(displayTotalLands, recommendedTotalLands) : undefined
  // Only the colors this deck is about: one it asks for (a suggestion above zero) or already has
  // sources for. Manual mode shows all five, since that's where you'd add a new color.
  const shownColors = WUBRG.filter((color) => isManual || (suggestedLandsByColor[color] ?? 0) > 0 || (displayCounts[color] ?? 0) > 0)

  return (
    <div className={`mana-base-controls${collapsed ? ' is-collapsed' : ''}`}>
      <div className="mana-base-controls__header">
        <CollapsibleHeading collapsed={collapsed} onToggle={toggleCollapsed}>
          Mana base
        </CollapsibleHeading>
        {!collapsed && (
          <label className="mana-base-controls__manual-toggle">
            <input type="checkbox" checked={isManual} onChange={toggleManual} /> Manual
          </label>
        )}
      </div>
      {!collapsed && (
        <>
          {/* One line: the land count, whether it clears the odds set below, and the explainer. */}
          <div className="mana-base-controls__total">
            {isManual ? (
              <input
                type="number"
                min={0}
                aria-label="Total lands"
                value={displayTotalLands}
                onChange={(event) => updateTotalLands(Number(event.target.value))}
              />
            ) : (
              <span className="mana-base-controls__total-value">{displayTotalLands}</span>
            )}
            <span className="mana-base-controls__total-label">lands</span>
            {landCheck && (
              <span className={`mana-base-controls__verdict is-${landCheck.verdict === 'short' ? 'low' : landCheck.verdict === 'extra' ? 'high' : 'good'}`}>
                {landCheck.verdict === 'short'
                  ? `${landCheck.by} short`
                  : landCheck.verdict === 'extra'
                    ? `${landCheck.by} more than needed`
                    : 'On track'}
              </span>
            )}
            <HintBubble label="How the land count is worked out">
              <p>
                <strong>Target: {recommendedTotalLands} lands.</strong> From Frank Karsten's formula, fitted to simulated games: it rises with your
                spells' average cost ({averageManaValue.toFixed(1)}) and drops a little for each cheap ramp piece ({rampPieces}).
              </p>
              <p>
                <strong>Odds below:</strong> how often you play a land on every turn through turn 3, 4 or 5 with the lands you run now. That's on
                the play, counting lands only (rocks and dorks are extra mana, not land drops), with one mulligan of a 0–1 or 6–7 land hand.
              </p>
              <p>Even good decks miss a drop by turn 5 about half the time. Card draw and ramp cover that gap.</p>
              <p>The color rows count every land that can make that color, so dual lands count twice. That's why they can add up to more than your land count.</p>
            </HintBubble>
          </div>
          <div className="mana-base-controls__odds" aria-label="Odds of hitting every land drop">
            <span>Every land drop through</span>
            {landDropTurns.map(({ turn, odds }) => (
              <span key={turn} className="mana-base-controls__odds-turn">
                <span className="mana-base-controls__odds-label">T{turn}</span> {Math.round(odds * 100)}%
              </span>
            ))}
          </div>
          <ul className="mana-base-controls__colors">
            {shownColors.map((color) => {
              const suggested = suggestedLandsByColor[color]
              const actual = displayCounts[color] ?? 0
              const verdict = suggested !== undefined && suggested > 0 ? evaluateCoverage(actual, suggested) : undefined
              return (
                <li key={color} className="mana-base-controls__color">
                  <ManaPip symbol={color} />
                  <span className="mana-base-controls__color-name">{COLOR_NAMES[color]}</span>
                  {verdict !== undefined && (
                    <span
                      className={`mana-base-controls__verdict is-${verdict}`}
                      title={`Aiming for ${suggested} sources able to produce ${COLOR_NAMES[color]}, based on its share of the mana symbols in your casting costs. You currently have ${actual}. Dual lands count toward every color they produce, so your color counts can add up to more than your total land count — that's expected, not a bug.`}
                    >
                      {COLOR_VERDICT_TEXT[verdict]}
                    </span>
                  )}
                  {isManual ? (
                    <input
                      type="number"
                      min={0}
                      aria-label={`${COLOR_NAMES[color]} sources`}
                      value={actual}
                      onChange={(event) => updateCount(color, Number(event.target.value))}
                    />
                  ) : (
                    <span className="mana-base-controls__color-count" title={`${actual} lands that make ${COLOR_NAMES[color]}`}>
                      {actual}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

export default ManaBaseControls
