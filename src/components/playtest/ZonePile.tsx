import type { DragEvent, MouseEvent, ReactNode } from 'react'
import { getGameDragData, type DraggedGameCard } from './dragGameCard'

export type ZoneKind = 'library' | 'graveyard' | 'exile' | 'command'

/** One small line icon per zone, so the piles tell apart at a glance and not only by their label. */
function ZoneIcon({ kind }: { kind: ZoneKind }) {
  const paths: Record<ZoneKind, string> = {
    // A stack of cards.
    library: 'M7 4h10v14H7z M5 6v14h10 M9 8h6 M9 11h6',
    // A headstone.
    graveyard: 'M6 21V10a6 6 0 0 1 12 0v11z M4 21h16 M12 9v6 M9.5 11.5h5',
    // A swirl, things leaving the game.
    exile: 'M12 3a9 9 0 1 0 9 9 M12 7a5 5 0 1 0 5 5 M12 11a1 1 0 1 0 1 1',
    // A crown.
    command: 'M4 18h16 M4 18 3 7l5 4 4-6 4 6 5-4-1 11',
  }
  return (
    <svg className="zone-pile__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[kind]} />
    </svg>
  )
}

type Props = {
  kind: ZoneKind
  label: string
  count: number
  onClick?: () => void
  /** Right-click: the zone's own action menu (see PlaytestView's zoneActions), opened at the click. */
  onContextMenu?: (event: MouseEvent) => void
  onDropCard?: (data: DraggedGameCard) => void
  /** Currently only wired up for the library pile — see PlaytestView's libraryHovered, which the
   *  F-key "flip top of library" shortcut targets the same way Delete targets hoveredInstanceId. */
  onMouseEnter?: () => void
  onMouseLeave?: () => void
  tutorialId?: string
  /** Another player is looking through this pile, in a few words ("Sam is searching"). */
  activity?: string
  children?: ReactNode
}

/** A stacked zone (library, graveyard, exile, command): shows its top card (or a card back), its count, and accepts drops. */
function ZonePile({ kind, label, count, onClick, onContextMenu, onDropCard, onMouseEnter, onMouseLeave, tutorialId, activity, children }: Props) {
  function handleDrop(event: DragEvent) {
    event.preventDefault()
    const data = getGameDragData(event)
    if (data) onDropCard?.(data)
  }

  return (
    <div
      className={`zone-pile zone-pile--${kind}`}
      data-tutorial-id={tutorialId}
      onDragOver={onDropCard ? (event) => event.preventDefault() : undefined}
      onDrop={onDropCard ? handleDrop : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <span className="zone-pile__head">
        <span className="zone-pile__name">{label}</span>
        <span className="zone-pile__count">{count}</span>
      </span>
      {activity && <span className="zone-activity">{activity}</span>}
      <div
        className={`zone-pile__slot ${onClick ? 'is-clickable' : ''}`}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-label={onClick ? `${label}, ${count} cards` : undefined}
        onClick={onClick}
        onContextMenu={
          onContextMenu
            ? (event) => {
                event.preventDefault()
                onContextMenu(event)
              }
            : undefined
        }
        onKeyDown={
          onClick
            ? (event) => {
                if (event.key === 'Enter' || event.key === ' ') onClick()
              }
            : undefined
        }
      >
        {children ?? (
          <span className="zone-pile__empty">
            <ZoneIcon kind={kind} />
          </span>
        )}
      </div>
    </div>
  )
}

export default ZonePile
