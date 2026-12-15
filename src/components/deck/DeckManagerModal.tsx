import { useEffect, useState } from 'react'
import { useDeckList } from '../../state/DeckListContext'
import ConfirmModal from '../shared/ConfirmModal'
import DeckManagerCommanders from './DeckManagerCommanders'
import { getSnapshots, type CardSnapshot } from '../../storage/cardCache'
import { colorStripeBackground, WUBRG, type Color } from '../../utils/colors'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { hasBracket, useDeckBrackets, type DeckBracketState } from '../../hooks/useDeckBrackets'
import { useProfiles } from '../../state/ProfileContext'
import type { Format } from '../../utils/scryfallQuery'
import './deckManager.css'

/** Union of every commander's color identity for one deck, in WUBRG order — feeds the row's color
 *  stripe. Falls back to empty (rendered as colorless) for non-commander decks or before the
 *  commander's snapshot has loaded. */
function getDeckColorIdentity(commanderIds: string[], snapshots: Map<string, CardSnapshot>): Color[] {
  const identity = new Set<Color>()
  for (const id of commanderIds) {
    for (const c of snapshots.get(id)?.color_identity ?? []) {
      if ((WUBRG as readonly string[]).includes(c)) identity.add(c as Color)
    }
  }
  return WUBRG.filter((c) => identity.has(c))
}

/** A Commander deck's bracket (1–5), with what put it there in the hover text. */
function BracketBadge({ state }: { state: DeckBracketState | undefined }) {
  if (!state || state.status === 'loading') {
    return <span className="deck-manager-row__bracket is-pending">Bracket …</span>
  }
  if (state.status === 'error') {
    return (
      <span className="deck-manager-row__bracket is-pending" title="Couldn't reach Commander Spellbook to check this deck. It'll try again next time.">
        Bracket ?
      </span>
    )
  }
  const { bracket, name } = state.estimate
  return (
    <span className={`deck-manager-row__bracket deck-manager-row__bracket--b${bracket}`} title={state.description}>
      Bracket {bracket} · {name}
    </span>
  )
}
/** The format step's tiles, in display order — Commander first since it's what most decks here
 *  are, then the paper constructed formats, then the Arena/online ones. Every Format must appear. */
const FORMAT_CHOICES: { format: Format; label: string; blurb: string }[] = [
  { format: 'commander', label: 'Commander', blurb: '100-card singleton led by a legendary commander' },
  { format: 'standard', label: 'Standard', blurb: '60+ cards from the current rotation' },
  { format: 'pioneer', label: 'Pioneer', blurb: '60+ cards, Return to Ravnica onward' },
  { format: 'modern', label: 'Modern', blurb: '60+ cards, Eighth Edition onward' },
  { format: 'legacy', label: 'Legacy', blurb: 'Nearly every card ever printed, with a ban list' },
  { format: 'vintage', label: 'Vintage', blurb: 'Every card ever; the strongest are restricted' },
  { format: 'pauper', label: 'Pauper', blurb: '60+ cards, commons only' },
  { format: 'brawl', label: 'Brawl', blurb: 'Commander-style singleton on MTG Arena' },
  { format: 'historic', label: 'Historic', blurb: "Arena's non-rotating format" },
  { format: 'alchemy', label: 'Alchemy', blurb: "Arena's digital-only Standard" },
  { format: 'penny', label: 'Penny Dreadful', blurb: 'Only the cheapest cards online' },
]

type Props = {
  onClose: () => void
}

function DeckManagerModal({ onClose }: Props) {
  useEscapeToClose(onClose)
  const { decks, activeDeckId, switchDeck, createDeck, deleteDeck, renameDeck } = useDeckList()
  const [newDeckName, setNewDeckName] = useState('')
  // Creating a deck is two steps: name it in the list view, then pick its format here.
  const [choosingFormat, setChoosingFormat] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [snapshots, setSnapshots] = useState<Map<string, CardSnapshot>>(new Map())
  const { activeProfileId } = useProfiles()
  const brackets = useDeckBrackets(activeProfileId, decks)

  // Commander art is cached locally alongside the rest of the deck's cards, so this is purely a
  // local IndexedDB lookup, not a network call — cheap enough to redo whenever the deck list changes.
  useEffect(() => {
    const ids = [...new Set(decks.flatMap((d) => d.commanderIds))]
    if (ids.length === 0) {
      setSnapshots(new Map())
      return
    }
    let cancelled = false
    void getSnapshots(ids).then((results) => {
      if (cancelled) return
      setSnapshots(new Map(results.filter((s): s is CardSnapshot => !!s).map((s) => [s.id, s])))
    })
    return () => {
      cancelled = true
    }
  }, [decks])

  async function handleCreate(format: Format | undefined) {
    await createDeck(newDeckName.trim() || 'New Deck', format)
    setNewDeckName('')
    setChoosingFormat(false)
    onClose()
  }

  async function handleSwitch(id: string) {
    await switchDeck(id)
    onClose()
  }

  async function handleConfirmDelete() {
    if (deletingId) await deleteDeck(deletingId)
    setDeletingId(null)
  }

  function startEditing(id: string, currentName: string) {
    setEditingId(id)
    setEditingName(currentName)
  }

  async function commitRename() {
    const name = editingName.trim()
    if (editingId && name) await renameDeck(editingId, name)
    setEditingId(null)
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Deck manager" onClick={onClose}>
      <div className="modal-content deck-manager" onClick={(event) => event.stopPropagation()}>
        {choosingFormat ? (
          <div className="deck-format-step">
            <h2>Choose a format</h2>
            <p className="deck-format-step__sub">
              For <strong>{newDeckName.trim() || 'New Deck'}</strong>. Sets the legality checks and search filters; you can
              change it later from the header.
            </p>
            <div className="deck-format-grid">
              {FORMAT_CHOICES.map((choice, index) => (
                <button
                  key={choice.format}
                  type="button"
                  className={`deck-format-tile ${index === 0 ? 'is-featured' : ''}`}
                  autoFocus={index === 0}
                  onClick={() => handleCreate(choice.format)}
                >
                  <span className="deck-format-tile__name">{choice.label}</span>
                  <span className="deck-format-tile__blurb">{choice.blurb}</span>
                </button>
              ))}
              <button type="button" className="deck-format-tile is-none" onClick={() => handleCreate(undefined)}>
                <span className="deck-format-tile__name">No format</span>
                <span className="deck-format-tile__blurb">Anything goes, no legality checks</span>
              </button>
            </div>
            <button type="button" onClick={() => setChoosingFormat(false)}>
              Back
            </button>
          </div>
        ) : (
          <>
            <h2>Your Decks</h2>
            <ul className="deck-manager-list">
              {decks.map((d) => (
                <li key={d.id} className={`deck-manager-row ${d.id === activeDeckId ? 'is-active' : ''}`}>
                  {editingId === d.id ? (
                    <input
                      type="text"
                      className="deck-manager-row__name-input"
                      autoFocus
                      value={editingName}
                      onChange={(event) => setEditingName(event.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') commitRename()
                        if (event.key === 'Escape') {
                          event.stopPropagation()
                          setEditingId(null)
                        }
                      }}
                    />
                  ) : (
                    <button type="button" className="deck-manager-row__main" onClick={() => handleSwitch(d.id)}>
                      <DeckManagerCommanders commanderIds={d.commanderIds} snapshots={snapshots} />
                      <span className="deck-manager-row__text">
                        <span className="deck-manager-row__name">
                          <span className="deck-manager-row__name-text">{d.name}</span>
                          {d.id === activeDeckId && <span className="deck-manager-row__badge">Active</span>}
                        </span>
                        <span
                          className="deck-manager-row__color-stripe"
                          style={{ background: colorStripeBackground(getDeckColorIdentity(d.commanderIds, snapshots)) }}
                        />
                        <span className="deck-manager-row__meta">
                          {d.format ? <span className="deck-manager-row__format">{d.format}</span> : null}
                          {d.cardCount} cards
                          {hasBracket(d) ? <BracketBadge state={brackets.get(d.id)} /> : null}
                        </span>
                      </span>
                    </button>
                  )}
                  <div className="deck-manager-row__actions">
                    <button type="button" aria-label={`Rename ${d.name}`} onClick={() => startEditing(d.id, d.name)}>
                      Rename
                    </button>
                    <button type="button" aria-label={`Delete ${d.name}`} onClick={() => setDeletingId(d.id)}>
                      Delete
                    </button>
                  </div>
                </li>
              ))}
              {decks.length === 0 && <li className="deck-manager-empty">No decks yet.</li>}
            </ul>
            <div className="deck-manager-create">
              <input
                type="text"
                placeholder="New deck name"
                value={newDeckName}
                onChange={(event) => setNewDeckName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                // preventDefault: the format step autofocuses its first tile during this same
                // keydown, and the Enter's default action would then "click" that tile, creating
                // a Commander deck before the step was ever seen.
                event.preventDefault()
                setChoosingFormat(true)
              }
                }}
              />
              <button type="button" onClick={() => setChoosingFormat(true)}>
                Create Deck
              </button>
            </div>
            <button type="button" onClick={onClose}>
              Close
            </button>
          </>
        )}
      </div>
      {deletingId && (
        <ConfirmModal
          title="Delete deck"
          message={`Delete "${decks.find((d) => d.id === deletingId)?.name}"? This can't be undone from within the app.`}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeletingId(null)}
        />
      )}
    </div>
  )
}

export default DeckManagerModal
