import { GAME_CHANGER_CATEGORY_LABELS, type GameChangerCategory } from '../../engine/gameChangers'
import './gameChangerTag.css'

/** Marks a card on the official Commander Game Changers list. `side` hangs it off the card's left
 *  edge (deck grid); otherwise it sits inline (deck list). */
function GameChangerTag({ category, side }: { category: GameChangerCategory; side?: boolean }) {
  const label = `Game Changer: ${GAME_CHANGER_CATEGORY_LABELS[category]}`
  return (
    <span className={`game-changer-tag ${side ? 'is-side' : ''}`} role="img" aria-label={label} title={label}>
      GC
    </span>
  )
}

export default GameChangerTag
