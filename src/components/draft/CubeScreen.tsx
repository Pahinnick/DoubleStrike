import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { autocompleteCardNames, getCardByFuzzyName, getCastingManaCost, resolveCardsByIdentifiers } from '../../api/scryfall'
import type { ScryfallCard } from '../../api/scryfallTypes'
import { cubeFileToText, nameKey, nameSimilarity, parseCubeList, resolveCubeList, type ParsedCubeLine } from '../../draft/cubeImport'
import type { Cube, CubeCard, CubeSummary } from '../../draft/types'
import { useHoverPreview } from '../../hooks/useHoverPreview'
import { deleteCube, listCubes, loadCube, saveCube } from '../../storage/cubeRepository'
import ConfirmModal from '../shared/ConfirmModal'
import ManaCost from '../shared/ManaCost'
import ColorBars from './ColorBars'
import { COLOR_GROUPS, colorGroupOf, countColors, swatchOf } from './draftCards'
import DraftShell, { DraftGroup, DraftPane, StatTile, StatusNote } from './DraftShell'

type Props = {
  profileId: string
  /** The cube to open on, or null for a new one. */
  initialCubeId: string | null
  /** Coming from a room: "Draft this cube" picks it there instead of opening a new one. */
  inRoom: boolean
  onBack: () => void
  onDraft: (cubeId: string) => void
}

// The size check is worked out for a standard draft.
const CHECK_PACKS = 3
const CHECK_PACK_SIZE = 15
const CHECK_PLAYERS = [2, 3, 4, 5, 6]
const CARDS_EACH = CHECK_PACKS * CHECK_PACK_SIZE
const LOOKUP_DELAY_MS = 700
const SUGGESTION_COUNT = 3
/** Less alike than this isn't worth suggesting. */
const MIN_SIMILARITY = 0.3
const MAX_FILE_BYTES = 5_000_000

type CubeDraft = {
  id: string
  name: string
  text: string
  fileName: string
  createdAt: string | null
  saved: boolean
  loading: boolean
}

/** What looking a list up came back with. `text` is the list it's the answer for. */
type Lookup = { text: string; cards: CubeCard[]; missing: ParsedCubeLine[] }

const newDraft = (): CubeDraft => ({ id: crypto.randomUUID(), name: '', text: '', fileName: '', createdAt: null, saved: false, loading: false })

/** Real card names a misspelled one might mean, best first. */
async function suggestNames(name: string): Promise<string[]> {
  // Scryfall's "fuzzy" lookup gives one answer at most. For more, its name search matches exact
  // beginnings only, so ask with the part before the typo and rank what comes back.
  const starts = [name.slice(0, Math.ceil(name.length * 0.6)), name.trim().split(/\s+/)[0]]
  const [meant, ...found] = await Promise.all([
    getCardByFuzzyName(name).catch(() => null),
    ...starts.map((start) => autocompleteCardNames(start).catch(() => [] as string[])),
  ])
  const ranked = [...new Set(found.flat())]
    .filter((n) => n !== meant?.name)
    .map((n) => ({ n, score: nameSimilarity(name, n.split(' // ')[0]) }))
    .filter(({ score }) => score >= MIN_SIMILARITY)
    .sort((a, b) => b.score - a.score)
    .map(({ n }) => n)
  return [...(meant ? [meant.name] : []), ...ranked].slice(0, SUGGESTION_COUNT)
}

function CubeRow({ card, quantity }: { card: ScryfallCard; quantity: number }) {
  const [hover] = useHoverPreview(card)
  return (
    <div className="draft-row cube-list__card" {...hover}>
      <span className="draft-row__bar" style={{ backgroundColor: swatchOf(card) }} aria-hidden="true" />
      <span className="cube-list__count">{quantity}×</span>
      <span className="draft-row__name">{card.name}</span>
      <ManaCost cost={getCastingManaCost(card)} />
    </div>
  )
}

/** Adding and checking a cube: drop in a file or paste a list, sort out any names that weren't
 *  found, see how many players it's big enough for, then save it or start drafting it. */
function CubeScreen({ profileId, initialCubeId, inRoom, onBack, onDraft }: Props) {
  const [cubes, setCubes] = useState<CubeSummary[]>([])
  // Cubes opened or started here, with whatever has been changed, so switching between them in the
  // list keeps unsaved work.
  const [drafts, setDrafts] = useState<Record<string, CubeDraft>>({})
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [mode, setMode] = useState<'file' | 'text'>('file')
  const [lookups, setLookups] = useState<Record<string, Lookup>>({})
  const [error, setError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<Record<string, string[]>>({})
  const askedRef = useRef<Set<string>>(new Set())
  const [dragging, setDragging] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [retries, setRetries] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // Every card found so far, by name and by id: editing one line doesn't look the whole list up
  // again, and a saved cube keeps the printings it has.
  const knownRef = useRef<Map<string, ScryfallCard>>(new Map())
  const byIdRef = useRef<Map<string, ScryfallCard>>(new Map())

  const remember = useCallback((cards: Iterable<ScryfallCard>) => {
    for (const card of cards) {
      byIdRef.current.set(card.id, card)
      for (const key of [nameKey(card.name), nameKey(card.name.split(' // ')[0])]) {
        if (!knownRef.current.has(key)) knownRef.current.set(key, card)
      }
    }
  }, [])

  const refresh = useCallback(() => listCubes(profileId).then(setCubes), [profileId])

  const patch = (id: string, change: Partial<CubeDraft>) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...change } }))
  const forget = (id: string) => setDrafts((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => key !== id)))

  const startNew = useCallback(() => {
    const draft = newDraft()
    setDrafts((prev) => ({ ...prev, [draft.id]: draft }))
    setCurrentId(draft.id)
    setMode('file')
    setError(null)
  }, [])

  const open = useCallback(
    async (id: string) => {
      setCurrentId(id)
      setMode('file')
      setError(null)
      const cube = await loadCube(profileId, id)
      if (!cube) return
      setDrafts((prev) =>
        prev[id] ? prev : { ...prev, [id]: { id, name: cube.name, text: '', fileName: 'Saved list', createdAt: cube.createdAt, saved: true, loading: true } },
      )
      // A cube is stored as card ids; the list shown needs their names back.
      const { cards, failed } = await resolveCardsByIdentifiers(cube.cards.map((c) => ({ id: c.scryfallId })))
      if (failed.length > 0) {
        setError("Couldn't load this cube's card names from Scryfall. Check your connection, then open it again.")
        forget(id)
        return
      }
      remember(cards)
      const text = cube.cards
        .map((c) => ({ name: byIdRef.current.get(c.scryfallId)?.name ?? c.scryfallId, quantity: c.quantity }))
        .map(({ name, quantity }) => (quantity > 1 ? `${quantity}x ${name}` : name))
        .join('\n')
      setDrafts((prev) => (prev[id]?.loading ? { ...prev, [id]: { ...prev[id], text, loading: false } } : prev))
      setLookups((prev) => ({ ...prev, [id]: { text, cards: cube.cards, missing: [] } }))
    },
    [profileId, remember],
  )

  const openedRef = useRef(false)
  useEffect(() => {
    if (openedRef.current) return
    openedRef.current = true
    void refresh()
    if (initialCubeId) void open(initialCubeId)
    else startNew()
  }, [initialCubeId, open, refresh, startNew])

  const current = currentId ? drafts[currentId] : undefined
  const lookup = currentId ? lookups[currentId] : undefined
  const text = current?.text ?? ''
  const lines = useMemo(() => parseCubeList(text), [text])
  const stale = lines.length > 0 && lookup?.text !== text

  // Look the list up as soon as it stops changing.
  useEffect(() => {
    if (!currentId || !stale) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      resolveCubeList(parseCubeList(text), knownRef.current)
        .then((result) => {
          remember(result.resolvedByName.values())
          if (cancelled) return
          setLookups((prev) => ({ ...prev, [currentId]: { text, cards: result.cards, missing: result.missing } }))
          setError(null)
        })
        .catch(() => {
          if (!cancelled) setError("Couldn't reach Scryfall to look up these cards. Check your connection and try again.")
        })
    }, LOOKUP_DELAY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [currentId, stale, text, remember, retries])

  const missing = useMemo(() => (lines.length > 0 ? (lookup?.missing ?? []) : []), [lines.length, lookup])
  useEffect(() => {
    for (const { name } of missing) {
      const key = nameKey(name)
      if (askedRef.current.has(key)) continue
      askedRef.current.add(key)
      void suggestNames(name).then((names) => setSuggestions((prev) => ({ ...prev, [key]: names })))
    }
  }, [missing])

  /** Rewrites, or drops, the one list line a name came from. */
  function replaceLine(entry: ParsedCubeLine, name: string | null) {
    if (!current) return
    const { id } = current
    setDrafts((prev) => {
      const rows = prev[id].text.split('\n')
      const at = rows.findIndex((row) => row.trim() === entry.sourceLine)
      if (at === -1) return prev
      if (name === null) rows.splice(at, 1)
      else rows[at] = entry.quantity > 1 ? `${entry.quantity}x ${name}` : name
      return { ...prev, [id]: { ...prev[id], text: rows.join('\n'), saved: false } }
    })
  }

  async function takeFile(file: File | undefined) {
    if (!file || !current) return
    setError(null)
    if (file.size > MAX_FILE_BYTES) {
      setError('That file is too big to be a card list.')
      return
    }
    const list = cubeFileToText(await file.text())
    if (!list) {
      setError(`Couldn't find any card names in ${file.name}. It should be a .txt or .csv file with one card per line.`)
      return
    }
    const nameFromFile = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
    patch(current.id, { text: list, fileName: file.name, name: current.name || nameFromFile, saved: false })
  }

  function dropFile(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    void takeFile(event.dataTransfer.files[0])
  }

  const cards = useMemo(() => (lines.length > 0 ? (lookup?.cards ?? []) : []), [lines.length, lookup])
  const total = cards.reduce((sum, c) => sum + c.quantity, 0)
  // Grouped by colour, A to Z within each; the columns then read down before across (cube-list CSS).
  const groups = useMemo(() => {
    const merged = new Map<string, number>()
    for (const c of cards) merged.set(c.scryfallId, (merged.get(c.scryfallId) ?? 0) + c.quantity)
    const rows = [...merged]
      .map(([id, quantity]) => ({ card: byIdRef.current.get(id), quantity }))
      .filter((r): r is { card: ScryfallCard; quantity: number } => r.card !== undefined)
      .sort((a, b) => a.card.name.localeCompare(b.card.name))
    return COLOR_GROUPS.map((group) => {
      const list = rows.filter((r) => colorGroupOf(r.card) === group.id)
      return { ...group, list, count: list.reduce((sum, r) => sum + r.quantity, 0) }
    }).filter((group) => group.list.length > 0)
  }, [cards])
  const colorCounts = countColors(cards.map((c) => ({ card: byIdRef.current.get(c.scryfallId), quantity: c.quantity })))
  const biggest = Math.min(6, Math.floor(total / CARDS_EACH))
  const ready = !!current && !current.loading && total > 0 && !stale

  async function save(): Promise<string | null> {
    if (!current || !ready) return null
    if (current.saved) return current.id
    const now = new Date().toISOString()
    const name = current.name.trim() || 'New cube'
    const cube: Cube = { id: current.id, name, cards, createdAt: current.createdAt ?? now, updatedAt: now }
    try {
      await saveCube(profileId, cube)
    } catch {
      setError("Couldn't save this cube. Try again in a moment.")
      return null
    }
    patch(current.id, { name, saved: true, createdAt: cube.createdAt })
    await refresh()
    return cube.id
  }

  async function draftIt() {
    const id = await save()
    if (id) onDraft(id)
  }

  async function removeCurrent() {
    if (!current) return
    await deleteCube(profileId, current.id)
    setConfirmDelete(false)
    const next = cubes.find((c) => c.id !== current.id)
    forget(current.id)
    await refresh()
    if (next && drafts[next.id]) setCurrentId(next.id)
    else if (next) void open(next.id)
    else startNew()
  }

  const isSavedCube = (id: string) => cubes.some((c) => c.id === id)
  const listed = [
    ...cubes.map((c) => {
      const draft = drafts[c.id]
      return { id: c.id, name: draft?.name || c.name, note: draft && !draft.saved ? 'Not saved' : `${c.cardCount} cards` }
    }),
    ...Object.values(drafts)
      .filter((d) => !isSavedCube(d.id))
      .map((d) => ({ id: d.id, name: d.name || 'New cube', note: 'Not saved' })),
  ]

  let note: { tone: 'good' | 'warn' | 'plain'; text: string }
  if (lines.length === 0 && !current?.loading) note = { tone: 'plain', text: 'Add a list to get started.' }
  else if (current?.loading || stale) note = { tone: 'plain', text: error ? "The list hasn't been checked yet." : 'Looking up the cards…' }
  else if (missing.length > 0)
    note = { tone: 'warn', text: `${missing.length} ${missing.length === 1 ? 'name needs' : 'names need'} a look. Anything not found is left out when you save.` }
  else if (biggest < 2) note = { tone: 'warn', text: `Every name found. Add ${2 * CARDS_EACH - total} more cards for a 2-player draft.` }
  else note = { tone: 'good', text: current?.saved ? 'Saved and ready to draft.' : 'Every name found. Ready to save.' }

  return (
    <DraftShell
      title="Draft · Cubes"
      primary={
        <>
          <button type="button" onClick={() => void save()} disabled={!ready || current?.saved}>
            {current?.saved ? 'Saved' : 'Save cube'}
          </button>
          <button type="button" className="app-header__primary" onClick={() => void draftIt()} disabled={!ready}>
            {current?.saved ? 'Draft this cube' : 'Save and draft'}
          </button>
        </>
      }
      actions={
        <button type="button" onClick={onBack}>
          {inRoom ? 'Back to the room' : 'Back to draft'}
        </button>
      }
    >
      <DraftPane label="Your cubes" side="left">
        <div className="draft-pane__head">
          <h2>Your cubes</h2>
          <button type="button" className="draft-small" onClick={startNew}>
            New cube
          </button>
        </div>
        <ul className="draft-list">
          {listed.map((c) => (
            <li key={c.id}>
              <button type="button" className="draft-option" aria-pressed={c.id === currentId} onClick={() => (drafts[c.id] ? setCurrentId(c.id) : void open(c.id))}>
                <span>{c.name}</span>
                <small>{c.note}</small>
              </button>
            </li>
          ))}
        </ul>
        <p className="draft-dim">A cube is your own list of cards to draft from, instead of set boosters.</p>
      </DraftPane>

      <DraftPane label="Cube">
        {error && (
          <div className="draft-banner" role="alert">
            <p>{error}</p>
            {stale && (
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  setRetries((n) => n + 1)
                }}
              >
                Try again
              </button>
            )}
          </div>
        )}
        {current && (
          <>
            <div className="draft-pane__head">
              <h2>{current.name || 'New cube'}</h2>
              {isSavedCube(current.id) && (
                <button type="button" className="draft-small" onClick={() => setConfirmDelete(true)}>
                  Delete cube
                </button>
              )}
            </div>
            <label className="draft-field cube-screen__name">
              Cube name
              <input type="text" value={current.name} placeholder="New cube" maxLength={80} onChange={(event) => patch(current.id, { name: event.target.value, saved: false })} />
            </label>

            <DraftGroup id="cube-source" title="Card list" count={`${lines.length} ${lines.length === 1 ? 'name' : 'names'}`}>
              <div className="draft-segment" role="group" aria-label="How to add cards">
                <button type="button" aria-pressed={mode === 'file'} onClick={() => setMode('file')}>
                  Upload a file
                </button>
                <button type="button" aria-pressed={mode === 'text'} onClick={() => setMode('text')}>
                  Paste or edit text
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.csv,text/plain,text/csv"
                aria-label="Cube list file"
                hidden
                onChange={(event) => {
                  void takeFile(event.target.files?.[0])
                  event.target.value = ''
                }}
              />
              {mode === 'file' && lines.length === 0 && (
                <div
                  className={`cube-drop${dragging ? ' is-over' : ''}`}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={dropFile}
                >
                  <strong>Drop your cube list here</strong>
                  <button type="button" onClick={() => fileInputRef.current?.click()}>
                    Choose a file
                  </button>
                  <p className="draft-dim">A .txt or .csv file with card names, such as a Cube Cobra export.</p>
                </div>
              )}
              {mode === 'file' && lines.length > 0 && (
                <div className="draft-row cube-file" onDragOver={(event) => event.preventDefault()} onDrop={dropFile}>
                  <strong>{current.fileName || 'Your list'}</strong>
                  <small>{lines.length} names</small>
                  <button type="button" className="draft-small" onClick={() => fileInputRef.current?.click()}>
                    Replace
                  </button>
                  <button type="button" className="draft-small" onClick={() => patch(current.id, { text: '', fileName: '', saved: false })}>
                    Remove
                  </button>
                </div>
              )}
              {mode === 'text' && (
                <>
                  <textarea
                    className="cube-screen__text"
                    aria-label="Card list"
                    rows={10}
                    placeholder={'Sol Ring\n2x Lightning Bolt\nCounterspell'}
                    value={current.text}
                    onChange={(event) => patch(current.id, { text: event.target.value, fileName: current.fileName || 'Pasted list', saved: false })}
                  />
                  <p className="draft-dim">One card per line. Put a number first for copies, like 3x Sol Ring.</p>
                </>
              )}
            </DraftGroup>

            {missing.length > 0 && (
              <DraftGroup id="cube-missing" title="Not found" count={missing.length}>
                <p className="draft-dim">Pick the card you meant, or leave it out.</p>
                {missing.map((entry, index) => {
                  const names = suggestions[nameKey(entry.name)]
                  return (
                    <div key={`${entry.sourceLine}-${index}`} className="draft-row cube-missing">
                      <span className="cube-missing__name">
                        <strong>{entry.name}</strong> {entry.quantity > 1 && <small>×{entry.quantity}</small>}
                      </span>
                      <span className="cube-missing__ideas">
                        {!names && <small>Looking for close matches…</small>}
                        {names?.length === 0 && <small>No close matches.</small>}
                        {names?.map((name) => (
                          <button key={name} type="button" className="draft-small" aria-label={`Use ${name} instead of ${entry.name}`} onClick={() => replaceLine(entry, name)}>
                            {name}
                          </button>
                        ))}
                      </span>
                      <button type="button" className="draft-small" aria-label={`Leave out ${entry.name}`} onClick={() => replaceLine(entry, null)}>
                        Leave out
                      </button>
                    </div>
                  )
                })}
              </DraftGroup>
            )}

            {groups.length > 0 && (
              <DraftGroup id="cube-found" title="Cards found" count={total}>
                <div className="cube-list">
                  {groups.map((group) => (
                    <div key={group.id}>
                      <h4>
                        <span className="draft-dot" style={{ backgroundColor: group.swatch }} aria-hidden="true" />
                        <span>{group.name}</span>
                        <span className="draft-pill">{group.count}</span>
                      </h4>
                      {group.list.map(({ card, quantity }) => (
                        <CubeRow key={card.id} card={card} quantity={quantity} />
                      ))}
                    </div>
                  ))}
                </div>
              </DraftGroup>
            )}
          </>
        )}
      </DraftPane>

      <DraftPane label="Check" side="right">
        <h2>Check</h2>
        <StatusNote tone={note.tone}>{note.text}</StatusNote>
        <div className="draft-tiles">
          <StatTile label="Cards" value={total} />
          <StatTile label="Not found" value={missing.length} />
        </div>
        <DraftGroup id="cube-size" title="Players" count={biggest >= 2 ? `Up to ${biggest}` : 'Too small'}>
          <p className="draft-dim">
            Cards needed for {CHECK_PACKS} packs of {CHECK_PACK_SIZE} each.
          </p>
          {CHECK_PLAYERS.map((players) => {
            const need = players * CARDS_EACH
            return (
              <div key={players} className="draft-row">
                <span className="draft-row__name">{players} players</span>
                <small>{need} cards</small>
                <strong className={`cube-size__answer${total >= need ? ' is-yes' : ''}`}>{total >= need ? 'Yes' : `${need - total} short`}</strong>
              </div>
            )
          })}
        </DraftGroup>
        {groups.length > 0 && (
          <DraftGroup id="cube-colors" title="Colors" count={Object.values(colorCounts).filter((n) => n > 0).length}>
            <ColorBars counts={colorCounts} />
          </DraftGroup>
        )}
      </DraftPane>

      {confirmDelete && current && (
        <ConfirmModal
          title="Delete cube"
          message={`Delete "${current.name || 'New cube'}"? This can't be undone.`}
          onConfirm={() => void removeCurrent()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </DraftShell>
  )
}

export default CubeScreen
