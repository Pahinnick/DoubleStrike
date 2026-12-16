import { useEffect, useMemo, useRef, useState } from 'react'
import { getCardsByIdentifiers, searchAllPrints } from '../../api/scryfall'
import type { ScryfallCard } from '../../api/scryfallTypes'
import { draftCardKey, parseDraftCardKey } from '../../draft/draftCard'
import type { DraftConfig } from '../../draft/types'
import type { Seat } from '../../net/protocol'
import { LIMITED_MIN_DECK_SIZE } from '../../engine/legality'
import { BASIC_LAND_NAMES, basicLandSlots, CURVE_COLUMNS, curveColumnOf, suggestBasicLands, type CurveColumn } from '../../engine/limitedDeck'
import { useDraftCardArt } from '../../hooks/useDraftCardArt'
import { useProfileSettings } from '../../hooks/useProfileSettings'
import { useDeck } from '../../state/DeckContext'
import { useDeckList } from '../../state/DeckListContext'
import type { DeckCard } from '../../state/types'
import { saveSnapshots, type CardSnapshot } from '../../storage/cardCache'
import { WUBRG, type Color } from '../../utils/colors'
import { SEAT_COLORS } from '../playtest/podLayout'
import ColorBars from './ColorBars'
import DraftCardTile from './DraftCardTile'
import { cardColors, COLOR_GROUPS, countColors, frontType, isCreature, isLand } from './draftCards'
import DraftShell, { DraftGroup, DraftPane, StatTile, StatusNote } from './DraftShell'

type Props = {
  /** Behind the tables or a match. Still mounted, as this owns the drafted deck. */
  hidden: boolean
  /** Every card this player drafted, as draft card keys (foil copies marked). */
  pool: string[]
  config: DraftConfig | null
  /** Everyone else from the draft who can play, and what they're doing right now. */
  matches: DraftMatchEntry[]
  /** The main button. `needsDeck`: not until the deck has enough cards. */
  primary: { label: string; run: () => void; needsDeck: boolean }
  onDeckTotal: (total: number) => void
  /** Head to the game table to play this player. */
  onPlay: (seat: Seat) => void
  onWatch: (room: string) => void
  onTables: () => void
  onLeave: () => void
}

/** One player in the Matches list, with what can be done about them: `join` (they're waiting for
 *  you), `sit` (they're at a table with a free seat), `watch` (mid-match), or `play` (open a table
 *  and wait for them). */
export type DraftMatchEntry = {
  seat: Seat
  name: string
  activity: string
  away: boolean
  /** You've already sat down against them. */
  played: boolean
  action: 'join' | 'sit' | 'watch' | 'play'
  /** The match room to watch. */
  room: string | null
}

const ACTION_LABELS: Record<DraftMatchEntry['action'], string> = { join: 'Join', sit: 'Sit down', watch: 'Watch', play: 'Play' }

type ColorFilter = Color | 'multi' | 'colorless'
type TypeFilter = 'all' | 'creatures' | 'spells' | 'lands'

const COLOR_FILTERS = COLOR_GROUPS.filter((group): group is Extract<(typeof COLOR_GROUPS)[number], { id: ColorFilter }> => group.id !== 'land')

function matchesColor(snapshot: CardSnapshot | undefined, filter: ColorFilter): boolean {
  const colors = cardColors(snapshot)
  if (filter === 'multi') return colors.length > 1
  if (filter === 'colorless') return colors.length === 0
  return colors.includes(filter)
}

function matchesType(snapshot: CardSnapshot | undefined, filter: TypeFilter): boolean {
  if (filter === 'all') return true
  const type = frontType(snapshot)
  if (filter === 'lands') return type.includes('Land')
  if (filter === 'creatures') return type.includes('Creature')
  return !type.includes('Creature') && !type.includes('Land')
}

/** Basic land printings to add from — the drafted set's own when it has them, else any printing. */
async function resolveBasicLands(setCode: string | undefined): Promise<{ ids: Record<Color, string>; cards: ScryfallCard[] }> {
  const ids: Partial<Record<Color, string>> = {}
  const found: ScryfallCard[] = []
  if (setCode) {
    try {
      for (const card of await searchAllPrints(`set:${setCode} t:basic`)) {
        const color = WUBRG.find((c) => card.name === BASIC_LAND_NAMES[c])
        if (color && !ids[color]) {
          ids[color] = card.id
          found.push(card)
        }
      }
    } catch {
      // Fall through to generic printings below.
    }
  }
  const missing = WUBRG.filter((color) => !ids[color])
  if (missing.length > 0) {
    for (const card of await getCardsByIdentifiers(missing.map((color) => ({ name: BASIC_LAND_NAMES[color] })))) {
      const color = WUBRG.find((c) => card.name === BASIC_LAND_NAMES[c])
      if (color && !ids[color]) {
        ids[color] = card.id
        found.push(card)
      }
    }
  }
  return { ids: ids as Record<Color, string>, cards: found }
}

/**
 * The post-draft deckbuilding space. The moment a draft finishes, the whole pool is saved as a real
 * deck (format "limited", every pick in the sideboard) so nothing is lost even if the app closes —
 * this screen then edits that deck: click a card in your pool to put it in your deck and back again,
 * add free basic lands (or let it suggest them from your colors), and watch the 40-card minimum.
 * The header's main button then goes to a match (see DraftView). The deck also stays in "My Decks".
 */
function DraftDeckBuilder({ hidden, pool, config, matches, primary, onDeckTotal, onPlay, onWatch, onTables, onLeave }: Props) {
  const { deck, dispatch } = useDeck()
  const { createDeck } = useDeckList()
  const { cardCacheEnabled } = useProfileSettings()
  const [draftDeckId, setDraftDeckId] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [basicIds, setBasicIds] = useState<Record<Color, string> | null>(null)
  const [colorFilter, setColorFilter] = useState<ColorFilter | null>(null)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const creatingRef = useRef(false)

  // Save the pool as a deck exactly once (the ref survives StrictMode's double-invoked effect).
  useEffect(() => {
    if (creatingRef.current) return
    creatingRef.current = true
    const sourceName = config?.source.name ?? 'Draft'
    const name = `Draft — ${sourceName} — ${new Date().toLocaleDateString()}`
    createDeck(name)
      .then((id) => {
        dispatch({ type: 'SET_FORMAT', format: 'limited' })
        for (const key of pool) {
          const { scryfallId } = parseDraftCardKey(key)
          dispatch({ type: 'ADD_CARD', scryfallId, board: 'sideboard' })
        }
        for (const key of pool) {
          const { scryfallId, foil } = parseDraftCardKey(key)
          if (foil) dispatch({ type: 'SET_CARD_FOIL', scryfallId, board: 'sideboard', foil: 'classic' })
        }
        setDraftDeckId(id)
      })
      .catch(() => setSaveError("Couldn't save your pool as a deck — your picks are still listed below."))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setCode = config?.source.kind === 'set' ? config.source.setCode : undefined
  useEffect(() => {
    let cancelled = false
    void resolveBasicLands(setCode).then(({ ids, cards }) => {
      if (cancelled) return
      if (cardCacheEnabled) void saveSnapshots(cards)
      setBasicIds(ids)
    })
    return () => {
      cancelled = true
    }
  }, [setCode, cardCacheEnabled])

  const editing = draftDeckId !== null && deck.id === draftDeckId
  const basicIdSet = useMemo(() => new Set(basicIds ? Object.values(basicIds) : []), [basicIds])
  const mainCards = editing ? deck.cards.filter((c) => c.board === 'mainboard') : []
  const poolCards = editing ? deck.cards.filter((c) => c.board === 'sideboard') : []

  const allIds = useMemo(() => {
    const ids = new Set(pool.map((key) => parseDraftCardKey(key).scryfallId))
    for (const id of basicIdSet) ids.add(id)
    return [...ids]
  }, [pool, basicIdSet])
  const art = useDraftCardArt(allIds)

  const keyOf = (card: DeckCard) => draftCardKey(card.scryfallId, card.foil !== undefined)
  const move = (card: DeckCard, toBoard: 'mainboard' | 'sideboard') =>
    dispatch({ type: 'MOVE_CARD_COPIES', scryfallId: card.scryfallId, fromBoard: card.board, toBoard, count: 1 })

  const basicCount = (color: Color) => (basicIds ? mainCards.find((c) => c.scryfallId === basicIds[color])?.quantity ?? 0 : 0)
  const setBasicCount = (color: Color, quantity: number) => {
    if (!basicIds) return
    const id = basicIds[color]
    const next = Math.max(0, quantity)
    if (mainCards.some((c) => c.scryfallId === id)) {
      dispatch({ type: 'SET_QUANTITY', scryfallId: id, board: 'mainboard', quantity: next })
    } else if (next > 0) {
      dispatch({ type: 'ADD_CARD', scryfallId: id, board: 'mainboard' })
      if (next > 1) dispatch({ type: 'SET_QUANTITY', scryfallId: id, board: 'mainboard', quantity: next })
    }
  }

  const spellsInDeck = mainCards.filter((c) => !basicIdSet.has(c.scryfallId))
  const nonbasicLandCount = spellsInDeck.filter((c) => isLand(art.snapshotFor(c.scryfallId))).reduce((sum, c) => sum + c.quantity, 0)
  const basicTotal = WUBRG.reduce((sum, color) => sum + basicCount(color), 0)
  const deckTotal = mainCards.reduce((sum, c) => sum + c.quantity, 0)
  const landTotal = basicTotal + nonbasicLandCount
  const creatureCount = spellsInDeck
    .filter((c) => isCreature(art.snapshotFor(c.scryfallId)))
    .reduce((sum, c) => sum + c.quantity, 0)

  useEffect(() => onDeckTotal(deckTotal), [deckTotal, onDeckTotal])

  function suggestLands() {
    const costs: string[] = []
    for (const card of spellsInDeck) {
      const snapshot = art.snapshotFor(card.scryfallId)
      if (!snapshot || isLand(snapshot)) continue
      for (let i = 0; i < card.quantity; i++) costs.push(snapshot.mana_cost)
    }
    const counts = suggestBasicLands(costs, basicLandSlots(nonbasicLandCount))
    for (const color of WUBRG) setBasicCount(color, counts[color])
  }

  const columns = new Map<CurveColumn, DeckCard[]>()
  for (const column of [...CURVE_COLUMNS, 'Lands'] as CurveColumn[]) columns.set(column, [])
  for (const card of spellsInDeck) {
    const snapshot = art.snapshotFor(card.scryfallId)
    columns.get(curveColumnOf(snapshot?.cmc ?? 0, isLand(snapshot)))?.push(card)
  }
  for (const list of columns.values()) {
    list.sort((a, b) => (art.snapshotFor(a.scryfallId)?.name ?? '').localeCompare(art.snapshotFor(b.scryfallId)?.name ?? ''))
  }

  const visiblePool = poolCards
    .filter((c) => {
      const snapshot = art.snapshotFor(c.scryfallId)
      return (colorFilter === null || matchesColor(snapshot, colorFilter)) && matchesType(snapshot, typeFilter)
    })
    .sort((a, b) => {
      const sa = art.snapshotFor(a.scryfallId)
      const sb = art.snapshotFor(b.scryfallId)
      return (sa?.cmc ?? 0) - (sb?.cmc ?? 0) || (sa?.name ?? '').localeCompare(sb?.name ?? '')
    })
  const poolTotal = poolCards.reduce((sum, c) => sum + c.quantity, 0)
  const short = LIMITED_MIN_DECK_SIZE - deckTotal
  const deckReady = short <= 0
  const colors = countColors(spellsInDeck.map((c) => ({ card: art.snapshotFor(c.scryfallId), quantity: c.quantity })))
  const countOf = (cards: DeckCard[]) => cards.reduce((sum, c) => sum + c.quantity, 0)
  const cardWord = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`

  const frame = {
    hidden,
    step: 3 as const,
    title: `Draft · ${config?.source.name ?? 'Deck'}`,
    actions: (
      <button type="button" onClick={onLeave}>
        Leave draft
      </button>
    ),
  }

  if (saveError || !editing) {
    return (
      <DraftShell {...frame}>
        <DraftPane label="Build your deck">
          <h2>Build your deck</h2>
          {saveError ? (
            <p className="search-status search-status--error" role="alert">
              {saveError}
            </p>
          ) : (
            <p className="draft-dim">{draftDeckId ? 'This draft deck is no longer the open deck.' : 'Saving your picks as a deck…'}</p>
          )}
        </DraftPane>
      </DraftShell>
    )
  }

  return (
    <DraftShell
      {...frame}
      primary={
        <button type="button" className="app-header__primary" onClick={primary.run} disabled={primary.needsDeck && !deckReady}>
          {primary.label}
        </button>
      }
    >
      <DraftPane label="Build your deck">
        <div className="draft-pane__head">
          <h2>Build your deck</h2>
          <p className="draft-dim">Saved to My Decks as you go, as “{deck.name}”.</p>
        </div>

        <DraftGroup id="lands" title="Basic lands" count={`${basicTotal} free`}>
          <div className="draft-lands">
            {WUBRG.map((color) => (
              <div key={color} className="draft-row draft-basic">
                <span className="draft-dot" style={{ backgroundColor: `var(--color-${color.toLowerCase()})` }} aria-hidden="true" />
                <span>{BASIC_LAND_NAMES[color]}</span>
                <button type="button" aria-label={`Remove a ${BASIC_LAND_NAMES[color]}`} onClick={() => setBasicCount(color, basicCount(color) - 1)} disabled={!basicIds || basicCount(color) === 0}>
                  −
                </button>
                <strong>{basicCount(color)}</strong>
                <button type="button" aria-label={`Add a ${BASIC_LAND_NAMES[color]}`} onClick={() => setBasicCount(color, basicCount(color) + 1)} disabled={!basicIds}>
                  +
                </button>
              </div>
            ))}
            <button type="button" onClick={suggestLands} disabled={!basicIds || spellsInDeck.length === 0} title="Fill up to 17 lands, split by the colored mana symbols in your deck">
              Suggest lands
            </button>
          </div>
        </DraftGroup>

        <DraftGroup id="deck" title="Deck" count={cardWord(countOf(spellsInDeck))}>
          <p className="draft-dim">Columns show what each card costs to cast. Click a card to send it back to your pool.</p>
          <div className="draft-curve">
            {[...columns.entries()].map(([column, cards]) => (
              <div key={column} className="draft-curve__column" role="group" aria-label={column === 'Lands' ? 'Lands' : `Costs ${column} mana`}>
                <div className="draft-curve__head">
                  <span className={column === 'Lands' ? 'draft-curve__lands' : 'draft-curve__cost'}>{column}</span>
                  <small>{cardWord(countOf(cards))}</small>
                </div>
                {cards.length === 0 && <div className="draft-curve__none">No cards</div>}
                <div className="draft-curve__stack">
                  {cards.map((card) => (
                    <DraftCardTile
                      key={`${card.scryfallId}-main`}
                      cardKey={keyOf(card)}
                      art={art}
                      size="normal"
                      verb="Remove"
                      badge={card.quantity > 1 ? `×${card.quantity}` : undefined}
                      onClick={() => move(card, 'sideboard')}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </DraftGroup>

        <DraftGroup id="build-pool" title="Pool" count={cardWord(poolTotal)}>
          <p className="draft-dim">Click a card to add it to your deck.</p>
          <div className="draft-filters">
            {COLOR_FILTERS.map((f) => (
              <button key={f.id} type="button" aria-pressed={colorFilter === f.id} onClick={() => setColorFilter((prev) => (prev === f.id ? null : f.id))}>
                <span className="draft-dot" style={{ backgroundColor: f.swatch }} aria-hidden="true" />
                {f.name}
              </button>
            ))}
            <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as TypeFilter)} aria-label="Card type">
              <option value="all">All types</option>
              <option value="creatures">Creatures</option>
              <option value="spells">Non-creature spells</option>
              <option value="lands">Lands</option>
            </select>
          </div>
          {visiblePool.length === 0 ? (
            <p className="draft-dim">{poolTotal === 0 ? 'Every card you drafted is in your deck.' : 'No pool cards match these filters.'}</p>
          ) : (
            <ul className="draft-pool-grid">
              {visiblePool.map((card) => (
                <li key={`${card.scryfallId}-pool`}>
                  <DraftCardTile
                    cardKey={keyOf(card)}
                    art={art}
                    size="normal"
                    verb="Add"
                    badge={card.quantity > 1 ? `×${card.quantity}` : undefined}
                    onClick={() => move(card, 'mainboard')}
                  />
                </li>
              ))}
            </ul>
          )}
        </DraftGroup>
      </DraftPane>

      <DraftPane label="Stats" side="right">
        <h2>Stats</h2>
        <StatusNote tone={deckReady ? 'good' : 'bad'}>{deckReady ? 'Ready to play.' : `Add ${short} more ${short === 1 ? 'card' : 'cards'} to play.`}</StatusNote>
        <div className="draft-tiles">
          <StatTile label="Cards" value={`${deckTotal} / ${LIMITED_MIN_DECK_SIZE}`} />
          <StatTile label="Lands" value={landTotal} />
          <StatTile label="Creatures" value={creatureCount} />
        </div>
        <DraftGroup id="matches" title="Matches" count={`${matches.length} ${matches.length === 1 ? 'player' : 'players'}`}>
          {matches.length === 0 && <p className="draft-dim">There's nobody else to play in this draft. You can still try your deck at the table on your own.</p>}
          {matches.length > 0 && (
            <>
              <ul className="draft-list">
                {matches.map((m) => (
                  <li key={m.seat} className={['draft-player', m.action === 'join' && 'is-waiting', m.away && 'is-away'].filter(Boolean).join(' ')}>
                    <span className="draft-dot" style={{ backgroundColor: SEAT_COLORS[m.seat] }} aria-hidden="true" />
                    <span className="draft-row__name">
                      <strong>{m.name}</strong>
                      <small>
                        {m.activity}
                        {m.played ? ' · Played' : ''}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="draft-small"
                      aria-label={`${ACTION_LABELS[m.action]}: ${m.name}`}
                      disabled={m.away || (m.action !== 'watch' && !deckReady)}
                      onClick={() => (m.action === 'watch' && m.room ? onWatch(m.room) : onPlay(m.seat))}
                    >
                      {ACTION_LABELS[m.action]}
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="draft-small" onClick={onTables}>
                See all tables
              </button>
            </>
          )}
        </DraftGroup>
        <DraftGroup id="deck-colors" title="Colors" count={Object.values(colors).filter((n) => n > 0).length}>
          <ColorBars counts={colors} />
        </DraftGroup>
      </DraftPane>
    </DraftShell>
  )
}

export default DraftDeckBuilder
