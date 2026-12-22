import { useState } from 'react'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { useHoverPreview } from '../../hooks/useHoverPreview'
import { getSnapshotImage, type CardSnapshot } from '../../storage/cardCache'
import type { GameCard, GameZone } from '../../state/gameReducer'
import type { FoilKind } from '../../state/types'

type Entry = { gameCard: GameCard; snapshot: CardSnapshot | undefined; foil?: FoilKind }

export type ViewerMove = { label: string; title?: string; run: (instanceId: string) => void }

type Props = {
  label: string
  entries: Entry[]
  onMove?: (instanceId: string, toZone: GameZone) => void
  onClose: () => void
  note?: string
  /** Shows a name/type filter box above the list — meant for the library ("tutor") view, where the
   *  list can be the whole deck; graveyard/exile are small enough not to need it. */
  searchable?: boolean
  /** Display only (no move buttons) — used for viewing an opponent's graveyard/exile in a pod. */
  readOnly?: boolean
  /** The zone being shown, so its rows don't offer moving a card to where it already is. */
  zone?: GameZone
  /** Where a card can go, in place of the usual zones: searching another player's library has its
   *  own places. `onMove` is not used then. */
  moves?: ViewerMove[]
  /** Dock beside the zone rail (see --zone-dock-right) instead of centering over a dimmed screen. */
  docked?: boolean
}

/** Filter chips for the searchable view, in this order; only types present in the zone show. A
 *  card matches every type on its front face's type line (an artifact creature is under both). */
const TYPE_FILTERS = ['Creature', 'Land', 'Artifact', 'Enchantment', 'Instant', 'Sorcery', 'Planeswalker', 'Battle'] as const
type TypeFilter = (typeof TYPE_FILTERS)[number]

function hasType(entry: Entry, type: TypeFilter): boolean {
  const snapshot = entry.snapshot
  if (!snapshot) return false
  const typeLine = snapshot.card_faces?.[0]?.type_line ?? snapshot.type_line
  return typeLine.split('—')[0].includes(type)
}

function matchesQuery(entry: Entry, query: string): boolean {
  if (!query) return true
  const q = query.toLowerCase()
  const name = entry.snapshot?.name ?? ''
  const typeLine = entry.snapshot?.type_line ?? ''
  return name.toLowerCase().includes(q) || typeLine.toLowerCase().includes(q)
}

/** Where a card in the viewer can be sent: every zone but the one it's already in. "Library"
 *  puts it on top; "Field" plays it to a free spot. */
const MOVE_TARGETS: { zone: GameZone; label: string; title?: string }[] = [
  { zone: 'hand', label: 'Hand' },
  { zone: 'battlefield', label: 'Field' },
  { zone: 'graveyard', label: 'Graveyard' },
  { zone: 'exile', label: 'Exile' },
  { zone: 'library', label: 'Library', title: 'Put on top of library' },
]

function ZoneViewerRow({ entry, moves }: { entry: Entry; moves: ViewerMove[] }) {
  const { gameCard, snapshot, foil } = entry
  const name = snapshot?.name ?? gameCard.scryfallId
  const image = snapshot ? getSnapshotImage(snapshot) : undefined
  const [hoverHandlers] = useHoverPreview(snapshot ?? { id: gameCard.scryfallId, oracle_id: '', name }, 'front', undefined, foil)

  return (
    <li className="zone-viewer__row" {...(snapshot ? hoverHandlers : {})}>
      {/* Just the art: a whole card shrunk this small has unreadable text, and hovering the row
          still shows the full card. */}
      {image ? <img className="zone-viewer__art" src={image.art_crop ?? image.small} alt="" /> : <span className="zone-viewer__img-placeholder" />}
      <span className="zone-viewer__body">
        <span className="zone-viewer__name">{name}</span>
        {moves.length > 0 && (
          <span className="zone-viewer__moves">
            {moves.map((t) => (
              <button key={t.label} type="button" title={t.title} onClick={() => t.run(gameCard.instanceId)}>
                {t.label}
              </button>
            ))}
          </span>
        )}
      </span>
    </li>
  )
}

function ZoneViewerModal({ label, entries, onMove, onClose, note, searchable, readOnly, zone, moves, docked }: Props) {
  useEscapeToClose(onClose)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<TypeFilter | null>(null)
  const typeCounts = searchable ? TYPE_FILTERS.map((type) => ({ type, count: entries.filter((e) => hasType(e, type)).length })).filter((t) => t.count > 0) : []
  const filtered = searchable ? entries.filter((entry) => matchesQuery(entry, query) && (!typeFilter || hasType(entry, typeFilter))) : entries
  const rowMoves: ViewerMove[] = readOnly
    ? []
    : (moves ??
      (onMove ? MOVE_TARGETS.filter((t) => t.zone !== zone).map((t) => ({ label: t.label, title: t.title, run: (id: string) => onMove(id, t.zone) })) : []))

  return (
    <div className={`modal-overlay ${docked ? 'modal-overlay--zone-dock' : ''}`} role="dialog" aria-modal="true" aria-label={label} onClick={onClose}>
      <div className={`modal-content zone-viewer ${docked ? 'zone-viewer--docked' : ''}`} onClick={(event) => event.stopPropagation()}>
        <h2>
          {label} ({entries.length})
        </h2>
        {note && <p className="zone-viewer__note">{note}</p>}
        {searchable && (
          <input
            type="text"
            className="zone-viewer__search"
            placeholder="Search name or type..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoFocus
          />
        )}
        {searchable && typeCounts.length > 1 && (
          <div className="zone-viewer__chips" role="group" aria-label="Filter by type">
            <button type="button" className={typeFilter === null ? 'is-active' : ''} aria-pressed={typeFilter === null} onClick={() => setTypeFilter(null)}>
              All {entries.length}
            </button>
            {typeCounts.map(({ type, count }) => (
              <button
                key={type}
                type="button"
                className={typeFilter === type ? 'is-active' : ''}
                aria-pressed={typeFilter === type}
                onClick={() => setTypeFilter(typeFilter === type ? null : type)}
              >
                {type} {count}
              </button>
            ))}
          </div>
        )}
        {entries.length === 0 && <p className="search-status">Nothing here.</p>}
        {entries.length > 0 && filtered.length === 0 && <p className="search-status">No matches.</p>}
        <ul className="zone-viewer__list">
          {filtered.map((entry) => (
            <ZoneViewerRow key={entry.gameCard.instanceId} entry={entry} moves={rowMoves} />
          ))}
        </ul>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

export default ZoneViewerModal
