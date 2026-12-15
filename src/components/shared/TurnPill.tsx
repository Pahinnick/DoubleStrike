import { turnLabel } from '../../utils/manaDisplay'
import './turnPill.css'

/** Average castable turn as a small pill: green early, neutral mid-game, amber late. `onArt`
 *  gives it a dark backing so it reads over card art (the deck grid). */
function TurnPill({ avgTurn, onArt }: { avgTurn: number | null; onArt?: boolean }) {
  const turn = turnLabel(avgTurn)
  const pill = (
    <span className={`turn-pill is-${turn.tier}`} title="Average turn you can cast it">
      {turn.text}
    </span>
  )
  return onArt ? <span className="turn-pill-backing">{pill}</span> : pill
}

export default TurnPill
