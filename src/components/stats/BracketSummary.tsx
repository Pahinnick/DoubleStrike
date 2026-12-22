import {
  BRACKET_NAMES,
  MAX_BRACKET_3_GAME_CHANGERS,
  MAX_BRACKET_4_FAST_MANA,
  MAX_BRACKET_4_GAME_CHANGERS,
  type BracketNumber,
} from '../../engine/deckBracket'
import { GAME_CHANGERS_AS_OF } from '../../engine/gameChangers'
import Chevron from '../shared/Chevron'
import { CollapsibleHeading, useSectionCollapsed } from './collapsibleSection'
import type { DeckBracketState } from '../../hooks/useDeckBrackets'

type Props = {
  state: DeckBracketState
}

/** What each bracket means, in a line — Wizards' own short descriptions, paraphrased. */
const BRACKET_BLURBS: Record<BracketNumber, string> = {
  1: 'Theme decks built to be weaker on purpose.',
  2: 'Precon-level decks: no Game Changers, two-card combos, land destruction or extra-turn chains.',
  3: `Stronger than a precon: up to ${MAX_BRACKET_3_GAME_CHANGERS} Game Changers (no fast mana), still no two-card combos.`,
  4: `High power: up to ${MAX_BRACKET_4_GAME_CHANGERS} Game Changers (${MAX_BRACKET_4_FAST_MANA} fast mana), combos and extra turns allowed, no land destruction.`,
  5: 'No restrictions at all, cEDH included.',
}

function CardList({ title, names }: { title: string; names: string[] }) {
  if (names.length === 0) return null
  return (
    <div className="stats-bracket__group">
      <span className="stats-bracket__group-title">
        {title} ({names.length})
      </span>
      <ul>
        {names.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  )
}

/** The Stats panel's Commander bracket box (see hooks/useDeckBrackets.ts, engine/deckBracket.ts).
 *  Optional information, so the whole box starts folded (the heading still shows the verdict); the
 *  reasoning under the verdict is a second fold, also closed until the player asks for it. */
function BracketSummary({ state }: Props) {
  const [collapsed, toggleCollapsed] = useSectionCollapsed('bracket')
  const [detailsCollapsed, toggleDetails] = useSectionCollapsed('bracket-details')
  const ready = state.status === 'ready'
  const bracket = ready ? state.estimate.bracket : undefined

  const heading = (
    <CollapsibleHeading
      collapsed={collapsed}
      onToggle={toggleCollapsed}
      summary={bracket ? `${bracket} · ${BRACKET_NAMES[bracket]}` : undefined}
    >
      Bracket
    </CollapsibleHeading>
  )

  if (!ready) {
    return (
      <div className={`stats-bracket${collapsed ? ' is-collapsed' : ''}`}>
        {heading}
        {!collapsed && (
          <p className="stats-bracket__note">
            {state.status === 'loading'
              ? 'Checking this deck with Commander Spellbook…'
              : "Couldn't reach Commander Spellbook. It'll try again after your next change."}
          </p>
        )}
      </div>
    )
  }

  const { estimate, facts } = state
  return (
    <div className={`stats-bracket stats-bracket--b${estimate.bracket}${collapsed ? ' is-collapsed' : ''}`}>
      {heading}
      {!collapsed && (
        <>
          <div className="stats-bracket__verdict">
            <span className="stats-bracket__number">{estimate.bracket}</span>
            <span className="stats-bracket__name">
              {BRACKET_NAMES[estimate.bracket]}
              <span className="stats-bracket__blurb">{BRACKET_BLURBS[estimate.bracket]}</span>
            </span>
          </div>
          <button
            type="button"
            className="stats-bracket__details-toggle"
            aria-expanded={!detailsCollapsed}
            onClick={toggleDetails}
          >
            <Chevron className="stats-collapsible__chevron" />
            {detailsCollapsed ? 'Why this bracket' : 'Hide details'}
          </button>
          {!detailsCollapsed && (
            <>
              <p className="stats-bracket__reasons">{estimate.reasons.join(' · ')}</p>
              <CardList
                title={`Game Changers, ${MAX_BRACKET_3_GAME_CHANGERS} max in bracket 3, ${MAX_BRACKET_4_GAME_CHANGERS} in bracket 4`}
                names={facts.gameChangers}
              />
              <CardList
                title={`Fast mana Game Changers, none in bracket 3, ${MAX_BRACKET_4_FAST_MANA} max in bracket 4`}
                names={facts.fastManaGameChangers ?? []}
              />
              <CardList title="Two-card combos" names={facts.twoCardCombos.map((c) => c.join(' + '))} />
              <CardList title="Three-card combos" names={facts.threeCardCombos.map((c) => c.join(' + '))} />
              <CardList title="Mass land denial" names={facts.massLandDenial} />
              <CardList title="Extra turns" names={facts.extraTurns} />
              <CardList title="Extra turn combos" names={facts.extraTurnCombos.map((c) => c.join(' + '))} />
              <p className="stats-bracket__note">
                {estimate.bracket === 2 && 'Bracket 1 is for decks built to be weaker on purpose; the cards alone can’t tell. '}
                The lowest bracket this list is allowed in, using the official Game Changers list ({GAME_CHANGERS_AS_OF}) and
                Commander Spellbook’s combo data.
              </p>
            </>
          )}
        </>
      )}
    </div>
  )
}

export default BracketSummary
