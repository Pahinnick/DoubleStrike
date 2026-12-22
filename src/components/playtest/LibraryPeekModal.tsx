import { useState, type DragEvent } from 'react'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { useHoverPreview } from '../../hooks/useHoverPreview'
import { getSnapshotImage, type CardSnapshot } from '../../storage/cardCache'
import type { GameCard } from '../../state/gameReducer'
import type { FoilKind } from '../../state/types'

export type PeekDestination = 'top' | 'bottom' | 'graveyard' | 'hand'

const MOVE_LABEL: Record<PeekDestination, string> = {
  top: 'To top',
  bottom: 'To bottom',
  graveyard: 'To graveyard',
  hand: 'Take to hand',
}

/** Destinations that land back in the library, where the relative order between same-destination
 *  cards is meaningful (it's what you'll draw next) and worth showing/letting the user change.
 *  Graveyard and hand are unordered piles as far as this app is concerned. */
const ORDERED_DESTINATIONS: PeekDestination[] = ['top', 'bottom']

export type PeekEntry = {
  gameCard: GameCard
  snapshot: CardSnapshot | undefined
  /** Choices offered for this card, in display order. A single option means the choice is forced
   *  (e.g. a land auto-exiled by cascade), so it stays in that pile. */
  options: [PeekDestination, ...PeekDestination[]]
  foil?: FoilKind
}

export type PeekPlacement = { instanceId: string; destination: PeekDestination }

type Props = {
  title: string
  /** Shown once, above the list — e.g. explaining cascade's auto-skip or that bottom order will be randomized. */
  note?: string
  entries: PeekEntry[]
  /** If true, the bottom pile gets shuffled after cards are moved there, so its order doesn't matter. */
  shuffleBottom?: boolean
  onConfirm: (placements: PeekPlacement[]) => void
  onClose: () => void
  /** Dock beside the zone rail instead of centering over a dimmed screen. */
  docked?: boolean
}

/** The piles in the order they're shown: top of the library first, bottom of it last. */
const PILE_ORDER: PeekDestination[] = ['top', 'hand', 'graveyard', 'bottom']

const PILE_HEADING: Record<PeekDestination, string> = {
  top: 'Top of library',
  bottom: 'Bottom of library',
  graveyard: 'Graveyard',
  hand: 'Your hand',
}

type RowProps = {
  entry: PeekEntry
  destination: PeekDestination
  ordered: boolean
  isFirst: boolean
  isLast: boolean
  dropEdge: 'before' | 'after' | null
  onChangeDestination: (destination: PeekDestination) => void
  onMove: (direction: -1 | 1) => void
  onDragStart: () => void
  onDragEnd: () => void
  onDragOver: (event: DragEvent<HTMLLIElement>) => void
}

function PeekRow({ entry, destination, ordered, isFirst, isLast, dropEdge, onChangeDestination, onMove, onDragStart, onDragEnd, onDragOver }: RowProps) {
  const { gameCard, snapshot, options, foil } = entry
  const name = snapshot?.name ?? gameCard.scryfallId
  const image = snapshot ? getSnapshotImage(snapshot) : undefined
  const [hoverHandlers] = useHoverPreview(snapshot ?? { id: gameCard.scryfallId, oracle_id: '', name }, 'front', undefined, foil)
  const others = options.filter((option) => option !== destination)

  return (
    <li
      className={`zone-viewer__row peek-row ${dropEdge ? `is-drop-${dropEdge}` : ''}`}
      draggable={options.length > 1 || ordered}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', name)
        onDragStart()
      }}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      {...(snapshot ? hoverHandlers : {})}
    >
      {image ? <img className="zone-viewer__art" src={image.art_crop ?? image.small} alt="" draggable={false} /> : <span className="zone-viewer__img-placeholder" />}
      <span className="zone-viewer__body">
        <span className="zone-viewer__name">{name}</span>
        <span className="zone-viewer__moves">
          {others.map((option) => (
            <button key={option} type="button" onClick={() => onChangeDestination(option)}>
              {MOVE_LABEL[option]}
            </button>
          ))}
          {ordered && !(isFirst && isLast) && (
            <span className="peek-row__order-buttons">
              <button type="button" disabled={isFirst} aria-label={`Move ${name} up`} onClick={() => onMove(-1)}>
                ▲
              </button>
              <button type="button" disabled={isLast} aria-label={`Move ${name} down`} onClick={() => onMove(1)}>
                ▼
              </button>
            </span>
          )}
        </span>
      </span>
    </li>
  )
}

/** Scry, surveil and cascade: the cards sit in piles, top of the library first and the bottom of it
 *  last, in the order they'll go back. Drag a card to reorder it or into another pile; its buttons
 *  and arrows do the same. */
function LibraryPeekModal({ title, note, entries, shuffleBottom = false, onConfirm, onClose, docked }: Props) {
  useEscapeToClose(onClose)
  const [destinations, setDestinations] = useState<Map<string, PeekDestination>>(
    () => new Map(entries.map((entry) => [entry.gameCard.instanceId, entry.options[0]])),
  )
  // Every card in the order it will be put back; each pile shows its own cards in this order.
  const [order, setOrder] = useState<string[]>(() => entries.map((entry) => entry.gameCard.instanceId))
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropAt, setDropAt] = useState<{ pile: PeekDestination; beside: string | null; edge: 'before' | 'after' } | null>(null)

  const entryById = new Map(entries.map((entry) => [entry.gameCard.instanceId, entry]))
  const piles = PILE_ORDER.filter((pile) => entries.some((entry) => entry.options.includes(pile)))
  const cardsIn = (pile: PeekDestination) => order.filter((id) => destinations.get(id) === pile)
  const isOrdered = (pile: PeekDestination) => ORDERED_DESTINATIONS.includes(pile) && !(pile === 'bottom' && shuffleBottom)
  const allows = (id: string, pile: PeekDestination) => entryById.get(id)?.options.includes(pile) ?? false

  /** Puts a card in a pile: beside another card there, or last when `beside` is null. */
  function place(id: string, pile: PeekDestination, beside: string | null = null, edge: 'before' | 'after' = 'after') {
    if (!allows(id, pile) || beside === id) return
    setDestinations((prev) => new Map(prev).set(id, pile))
    setOrder((prev) => {
      const rest = prev.filter((other) => other !== id)
      const at = beside === null ? rest.length : rest.indexOf(beside) + (edge === 'after' ? 1 : 0)
      return [...rest.slice(0, at), id, ...rest.slice(at)]
    })
  }

  function endDrag() {
    setDragging(null)
    setDropAt(null)
  }

  return (
    <div className={`modal-overlay ${docked ? 'modal-overlay--zone-dock' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`modal-content zone-viewer ${docked ? 'zone-viewer--docked' : ''}`} onClick={(event) => event.stopPropagation()}>
        <h2>{title}</h2>
        {note && <p className="zone-viewer__note">{note}</p>}
        {entries.length === 0 && <p className="search-status">Nothing left in your library.</p>}
        <div className="peek-piles">
          {entries.length > 0 &&
            piles.map((pile) => {
              const cards = cardsIn(pile)
              return (
                <section
                  key={pile}
                  className={`peek-pile ${dragging && dropAt?.pile === pile ? 'is-drop-target' : ''}`}
                  aria-label={PILE_HEADING[pile]}
                  onDragOver={(event) => {
                    if (!dragging || !allows(dragging, pile)) return
                    event.preventDefault()
                    // Over a card, its own handler has already said where; anywhere else is last.
                    if (event.target instanceof Element && event.target.closest('.peek-row')) return
                    setDropAt({ pile, beside: null, edge: 'after' })
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    if (dragging && dropAt) place(dragging, dropAt.pile, dropAt.beside, dropAt.edge)
                    endDrag()
                  }}
                >
                  <h3>{PILE_HEADING[pile]}</h3>
                  {cards.length === 0 && <p className="peek-pile__empty">Drag cards here</p>}
                  <ul className="zone-viewer__list">
                    {cards.map((id, i) => (
                      <PeekRow
                        key={id}
                        entry={entryById.get(id)!}
                        destination={pile}
                        ordered={isOrdered(pile)}
                        isFirst={i === 0}
                        isLast={i === cards.length - 1}
                        dropEdge={dragging && dragging !== id && dropAt?.beside === id ? dropAt.edge : null}
                        onChangeDestination={(next) => place(id, next)}
                        onMove={(direction) => place(id, pile, cards[i + direction], direction < 0 ? 'before' : 'after')}
                        onDragStart={() => setDragging(id)}
                        onDragEnd={endDrag}
                        onDragOver={(event) => {
                          if (!dragging || !allows(dragging, pile)) return
                          const row = event.currentTarget.getBoundingClientRect()
                          setDropAt({ pile, beside: id, edge: event.clientY < row.top + row.height / 2 ? 'before' : 'after' })
                        }}
                      />
                    ))}
                  </ul>
                </section>
              )
            })}
        </div>
        <button
          type="button"
          onClick={() => onConfirm(order.map((instanceId) => ({ instanceId, destination: destinations.get(instanceId)! })))}
        >
          Confirm
        </button>
      </div>
    </div>
  )
}

export default LibraryPeekModal
