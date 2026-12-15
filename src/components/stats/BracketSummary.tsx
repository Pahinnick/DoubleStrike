import {
  BRACKET_NAMES,
  MAX_BRACKET_3_GAME_CHANGERS,
  MAX_BRACKET_4_FAST_MANA,
  MAX_BRACKET_4_GAME_CHANGERS,
  type BracketNumber,
} from '../../engine/deckBracket'
import { GAME_CHANGERS_AS_OF } from '../../engine/gameChangers'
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

/** The Stats panel's Commander bracket box (see hooks/useDeckBrackets.ts, engine/deckBracket.ts). */
function BracketSummary({ state }: Props) {
  if (state.status !== 'ready') {
    return (
      <div className="stats-bracket">
        <h3>Bracket</h3>
        <p className="stats-bracket__note">
          {state.status === 'loading'
            ? 'Checking this deck with Commander Spellbook…'
            : "Couldn't reach Commander Spellbook. It'll try again after your next change."}
        </p>
      </div>
    )
  }

  const { estimate, facts } = state
  const bracket = estimate.bracket
  return (
    <div className={`stats-bracket stats-bracket--b${bracket}`}>
      <h3>Bracket</h3>
      <div className="stats-bracket__verdict">
        <span className="stats-bracket__number">{bracket}</span>
        <span className="stats-bracket__name">
          {BRACKET_NAMES[bracket]}
          <span className="stats-bracket__blurb">{BRACKET_BLURBS[bracket]}</span>
        </span>
      </div>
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
      <CardList title="Mass land denial" names={facts.massLandDenial} />
      <CardList title="Extra turns" names={facts.extraTurns} />
      <CardList title="Extra turn combos" names={facts.extraTurnCombos.map((c) => c.join(' + '))} />
      <p className="stats-bracket__note">
        {bracket === 2 && 'Bracket 1 is for decks built to be weaker on purpose; the cards alone can’t tell. '}
        The lowest bracket this list is allowed in, using the official Game Changers list ({GAME_CHANGERS_AS_OF}) and
        Commander Spellbook’s combo data.
      </p>
    </div>
  )
}

export default BracketSummary
