import type { CSSProperties, DragEvent, MouseEvent } from 'react'
import type { PtCounterPile } from '../../net/protocol'
import { formatSigned, swatchFor } from './counterFormat'
import { setCounterDragData } from './dragCounterPile'
import { useNumberEntry } from './useNumberEntry'

type Props = {
  items: PtCounterPile[]
  side: 'left' | 'right'
  /** The battlefield card these piles live on — only needed to tag an outgoing drag with where
   *  it came from (see `sourceInstanceId` doc below); a static stack has nothing to drag. */
  sourceInstanceId?: string
  /** That card's owner, when it's another player's. */
  sourcePlayerId?: string
  /** Present only for your own battlefield cards — omitting it renders a static, non-interactive
   *  stack. Power and toughness move independently (see gameReducer's ADJUST_PT_COUNTER_PILE doc)
   *  so a default +1/+1 pile can be nudged to an asymmetric bonus like +1/+0 for an Equipment. */
  onAdjust?: (pileId: string, powerDelta: number, toughnessDelta: number) => void
  onRemove?: (pileId: string) => void
}

/** Power/toughness counterpart to CounterPileStack — same chip look and left/right-click
 *  interaction. Power and toughness are each their own click target (left: +1, right: -1) so a
 *  pile can become asymmetric (e.g. an Equipment's +1/+0), and the "/" between them is a third
 *  click target that adjusts both at once, for the common symmetric case. Interactive chips are
 *  also draggable onto another of your own battlefield cards to move the whole pile there — see
 *  PlaytestView's per-card onDrop and gameReducer's MOVE_PT_COUNTER_PILE. */
function PtCounterPileStack({ items, side, sourceInstanceId, sourcePlayerId, onAdjust, onRemove }: Props) {
  const { middleClick, prompt } = useNumberEntry()
  if (items.length === 0) return null
  const interactive = !!onAdjust

  function stop(event: MouseEvent) {
    event.stopPropagation()
  }

  return (
    <div className={`playtest-card__counter-stack playtest-card__counter-stack--${side}`}>
      {items.map((item) => (
        <div
          key={item.id}
          className={`playtest-card__counter-pile ${interactive ? 'playtest-card__counter-pile--interactive' : ''}`}
          style={{ '--pile-color': swatchFor(item.color) } as CSSProperties}
          title={interactive ? 'Drag onto another card to move the pile there' : undefined}
          draggable={interactive && !!sourceInstanceId}
          onDragStart={
            interactive && sourceInstanceId
              ? (event: DragEvent) => {
                  stop(event)
                  setCounterDragData(event, { fromInstanceId: sourceInstanceId, fromPlayerId: sourcePlayerId, pileId: item.id, kind: 'pt' })
                }
              : undefined
          }
          onMouseDown={interactive ? stop : undefined}
        >
          <span className="playtest-card__counter-pile-value">
            <span
              className="playtest-card__counter-pile-stat"
              title={interactive ? 'Power — left-click: +1 · right-click: -1 · middle-click: type a number' : undefined}
              {...(interactive ? middleClick('Power', item.power, (next) => onAdjust!(item.id, next - item.power, 0), true) : {})}
              onClick={
                interactive
                  ? (event) => {
                      stop(event)
                      onAdjust!(item.id, 1, 0)
                    }
                  : undefined
              }
              onContextMenu={
                interactive
                  ? (event) => {
                      event.preventDefault()
                      stop(event)
                      onAdjust!(item.id, -1, 0)
                    }
                  : undefined
              }
            >
              {formatSigned(item.power)}
            </span>
            <span
              className="playtest-card__counter-pile-sep"
              title={interactive ? 'Both — left-click: +1/+1 · right-click: -1/-1 · middle-click: type a number for both' : undefined}
              {...(interactive
                ? middleClick(
                    'Power and toughness',
                    item.power,
                    (next) => onAdjust!(item.id, next - item.power, next - item.toughness),
                    true,
                  )
                : {})}
              onClick={
                interactive
                  ? (event) => {
                      stop(event)
                      onAdjust!(item.id, 1, 1)
                    }
                  : undefined
              }
              onContextMenu={
                interactive
                  ? (event) => {
                      event.preventDefault()
                      stop(event)
                      onAdjust!(item.id, -1, -1)
                    }
                  : undefined
              }
            >
              /
            </span>
            <span
              className="playtest-card__counter-pile-stat"
              title={interactive ? 'Toughness — left-click: +1 · right-click: -1 · middle-click: type a number' : undefined}
              {...(interactive ? middleClick('Toughness', item.toughness, (next) => onAdjust!(item.id, 0, next - item.toughness), true) : {})}
              onClick={
                interactive
                  ? (event) => {
                      stop(event)
                      onAdjust!(item.id, 0, 1)
                    }
                  : undefined
              }
              onContextMenu={
                interactive
                  ? (event) => {
                      event.preventDefault()
                      stop(event)
                      onAdjust!(item.id, 0, -1)
                    }
                  : undefined
              }
            >
              {formatSigned(item.toughness)}
            </span>
          </span>
          {interactive && onRemove && (
            <span className="playtest-card__counter-pile-controls">
              <button
                type="button"
                className="playtest-card__counter-pile-remove"
                title="Remove this counter pile"
                onClick={(event) => {
                  stop(event)
                  onRemove(item.id)
                }}
              >
                ×
              </button>
            </span>
          )}
        </div>
      ))}
      {prompt}
    </div>
  )
}

export default PtCounterPileStack
