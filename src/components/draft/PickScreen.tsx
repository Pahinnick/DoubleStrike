import { useEffect, useMemo, useRef, useState } from 'react'
import { boosterLabelOf, recipeFor } from '../../draft/boosters'
import { parseDraftCardKey, scryfallIdsOf } from '../../draft/draftCard'
import { nextHolder, passDirection, seatsInTableOrder } from '../../draft/draftEngine'
import { drawWrappers } from '../../draft/packArt'
import { isDealtTo, loadOpenedRounds, loadSkipOpening, revealOrder, saveOpenedRounds, saveSkipOpening } from '../../draft/packOpening'
import type { CurrentPack, DraftSession } from '../../draft/useDraftSession'
import { useDraftCardArt } from '../../hooks/useDraftCardArt'
import type { Seat } from '../../net/protocol'
import { CARD_SIZES, type CardSizeKey } from '../../utils/cardSize'
import { SEAT_COLORS } from '../playtest/podLayout'
import CardSizeToggle from '../shared/CardSizeToggle'
import DraftCardTile from './DraftCardTile'
import DraftShell, { DraftPane } from './DraftShell'
import PackWrapper from './PackWrapper'
import PicksPanel from './PicksPanel'

type Props = {
  session: DraftSession
  onLeave: () => void
}

/** A pack on its way to the next player: what it held, which card was kept, and which way it goes.
 *  `gridKey` keeps the same cards on screen, so they move off rather than being drawn afresh. */
type Leaving = { cards: string[]; kept: number; round: number; gridKey: string }

/** Our own pack, from sealed to fully turned over. */
type Opening = { packId: string; tearing: boolean; cards: string[]; shown: number }

// The way out: every card starts a moment after the last, then crosses the screen (draft.css).
const OUT_MS = 600
const OUT_DELAY_MS = 150
const OUT_STAGGER_MS = 22
const IN_STAGGER_MS = 28
const TEAR_MS = 750
/** Long enough to outlast the session's double-click guard, short enough not to be waited on. */
const REDUCED_OUT_MS = 380
const PICK_SIZE_KEY = 'doublestrike.draft.cardSize'
const PICK_WIDTHS: Record<CardSizeKey, number> = { small: 112, medium: 140, large: 184 }

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function loadPickSize(): CardSizeKey {
  try {
    const saved = localStorage.getItem(PICK_SIZE_KEY)
    return saved && saved in CARD_SIZES ? (saved as CardSizeKey) : 'medium'
  } catch {
    return 'medium'
  }
}

const RARITY_NAMES: Record<string, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', mythic: 'Mythic', special: 'Special', bonus: 'Bonus' }

/** Making picks: open your own pack each round, keep a card, pass the rest along, take what's
 *  passed to you. */
function PickScreen({ session, onLeave }: Props) {
  const { config, currentPack: pack, myPool, roster, seat: mySeat, roomCode } = session
  const isSet = config?.source.kind === 'set'
  const sourceName = config?.source.name ?? 'Draft'
  const packsPerPlayer = config?.packsPerPlayer ?? 3

  const [cardSize, setCardSize] = useState(loadPickSize)
  const [skip, setSkip] = useState(loadSkipOpening)
  const [openedRounds, setOpenedRounds] = useState<number[]>(() => loadOpenedRounds(roomCode ?? ''))
  const [opening, setOpening] = useState<Opening | null>(null)
  const [leaving, setLeaving] = useState<Leaving | null>(null)
  const timersRef = useRef<Set<number>>(new Set())
  useEffect(() => {
    const timers = timersRef.current
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [])
  const later = (run: () => void, ms: number) => {
    const timer = window.setTimeout(() => {
      timersRef.current.delete(timer)
      run()
    }, ms)
    timersRef.current.add(timer)
  }

  // This draft's wrappers, drawn once: a different creature on each pack, and a fresh mix per draft.
  const [wrappers] = useState(() => {
    const source = config?.source
    const sourceKey = !source ? '' : source.kind === 'set' ? `set:${source.setCode}` : `cube:${source.name}`
    return drawWrappers(sourceKey, config?.wrapperArt ?? [], packsPerPlayer)
  })

  const ids = useMemo(() => [...scryfallIdsOf([...(pack?.cards ?? []), ...(leaving?.cards ?? []), ...myPool]), ...wrappers], [pack, leaving, myPool, wrappers])
  const art = useDraftCardArt(ids)
  const rarityOf = (id: string) => art.snapshotFor(id)?.rarity

  // --- our own pack: sealed, torn open, turned over ---------------------------------------------

  const openingThis = pack && opening?.packId === pack.packId ? opening : null
  const isSealed = !!pack && mySeat !== null && isDealtTo(pack.packId, pack.round, mySeat) && !openedRounds.includes(pack.round)
  const isPile = !!openingThis && !openingThis.tearing && openingThis.shown < openingThis.cards.length
  const showWrapper = isSealed && !leaving
  const showPile = isPile && !leaving

  function markOpened(round: number) {
    const rounds = [...openedRounds, round]
    setOpenedRounds(rounds)
    saveOpenedRounds(roomCode ?? '', rounds)
  }

  function turnOverOrder(target: CurrentPack): string[] {
    return isSet ? revealOrder(target.cards, rarityOf) : target.cards
  }

  function tearOpen() {
    if (!pack || opening?.tearing) return
    const target = pack
    setOpening({ packId: target.packId, tearing: true, cards: [], shown: 0 })
    later(
      () => {
        setOpening({ packId: target.packId, tearing: false, cards: turnOverOrder(target), shown: 0 })
        markOpened(target.round)
      },
      prefersReducedMotion() ? 0 : TEAR_MS,
    )
  }

  // With "Skip pack opening" on, each new pack is simply there, like the ones passed to you.
  useEffect(() => {
    if (skip && showWrapper && pack && !opening?.tearing) markOpened(pack.round)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip, showWrapper, pack?.packId])

  function toggleSkip(next: boolean) {
    setSkip(next)
    saveSkipOpening(next)
    if (next && openingThis && isPile) setOpening({ ...openingThis, shown: openingThis.cards.length })
  }

  // --- picking and passing ----------------------------------------------------------------------

  /** The pack as laid out on screen: in turned-over order if we just opened it, else as it came. */
  const laidOut = openingThis && !openingThis.tearing ? openingThis.cards : (pack?.cards ?? [])

  function pick(index: number) {
    if (!pack || leaving || showWrapper || showPile) return
    const cards = laidOut
    if (!session.pickCard(cards[index])) return
    setLeaving({ cards, kept: index, round: pack.round, gridKey })
    setOpening(null)
    const ms = prefersReducedMotion() ? REDUCED_OUT_MS : OUT_DELAY_MS + OUT_STAGGER_MS * cards.length + OUT_MS + 20
    later(() => setLeaving(null), ms)
  }

  // --- who's on either side ---------------------------------------------------------------------

  const seats = seatsInTableOrder(Object.keys(roster).map((s) => Number(s) as Seat))
  const round = leaving?.round ?? pack?.round ?? Math.max(0, ...openedRounds)
  const passesLeft = passDirection(round) === 1
  const nameAt = (seat: Seat | null) => (seat === null ? null : (roster[seat] ?? `Seat ${seat + 1}`))
  const neighbours = mySeat !== null && seats.length > 1
  const passTo = neighbours ? nameAt(nextHolder(mySeat, round, seats)) : null
  // Whoever passes to us is the one the pack would reach if it went round the other way.
  const passFrom = neighbours ? nameAt(nextHolder(mySeat, round + 1, seats)) : null
  const side = passesLeft ? 'left' : 'right'

  const picked = myPool.length
  const cardsPerPack = config?.packSize ?? 15
  const totalPicks = Math.max(cardsPerPack * packsPerPlayer, picked)
  const kind = !isSet ? 'Cube pack' : config?.source.kind === 'set' ? boosterLabelOf(recipeFor(config.source.setCode, config.source.boosterType)) : 'Booster'
  const keptName = leaving ? art.snapshotFor(parseDraftCardKey(leaving.cards[leaving.kept]).scryfallId)?.name.split(' // ')[0] : undefined

  let heading: string
  if (leaving) heading = keptName ? `You took ${keptName}` : 'Passing the pack'
  else if (showWrapper) heading = `Open pack ${(pack?.round ?? 0) + 1}`
  else if (showPile && openingThis) heading = `Pack ${round + 1}: ${openingThis.shown} of ${openingThis.cards.length} turned over`
  else if (pack) heading = `Pack ${pack.round + 1}, pick ${Math.max(1, cardsPerPack - pack.cards.length + 1)}`
  else heading = 'Waiting for a pack'

  const grid = leaving ? leaving.cards : showPile && openingThis ? openingThis.cards.slice(0, openingThis.shown) : showWrapper ? [] : laidOut
  // Cards we turned over ourselves are already on the table; anything else flies in.
  const arrives = !leaving && !openingThis
  // A new key per arrival replays the fly-in; the same pack can come round again, smaller.
  const gridKey = leaving ? leaving.gridKey : openingThis ? `${openingThis.packId}-open` : `${pack?.packId}-${pack?.cards.length}`

  function tileClass(index: number, key: string): string {
    const rarity = rarityOf(parseDraftCardKey(key).scryfallId)
    const big = openingThis && isSet && (rarity === 'rare' || rarity === 'mythic')
    return [
      'pick-tile',
      leaving && (index === leaving.kept ? 'is-kept' : passesLeft ? 'goes-left' : 'goes-right'),
      arrives && (passesLeft ? 'comes-from-right' : 'comes-from-left'),
      showPile && 'is-turning',
      big && `is-${rarity}`,
    ]
      .filter(Boolean)
      .join(' ')
  }

  const delayOf = (index: number) => {
    if (leaving) return index === leaving.kept ? 0 : OUT_DELAY_MS + OUT_STAGGER_MS * (passesLeft ? index : leaving.cards.length - 1 - index)
    return arrives ? IN_STAGGER_MS * (passesLeft ? index : grid.length - 1 - index) : 0
  }

  const toLabel = <span className={leaving ? 'is-lit' : ''}>{passesLeft ? `← To ${passTo}` : `To ${passTo} →`}</span>

  return (
    <DraftShell
      step={2}
      title={`Draft · ${sourceName}`}
      actions={
        <button type="button" onClick={onLeave}>
          Leave draft
        </button>
      }
    >
      <DraftPane label={showWrapper || showPile ? 'Your packs' : 'Players'} side="left">
        {showWrapper || showPile ? (
          <>
            <h2>Your packs</h2>
            <ol className="draft-list">
              {Array.from({ length: packsPerPlayer }, (_, i) => {
                const artCard = wrappers[i] ? art.snapshotFor(wrappers[i]) : undefined
                const thumb = artCard?.image_uris?.art_crop ?? artCard?.card_faces?.[0]?.image_uris?.art_crop
                const state = i < round ? 'Finished' : i > round ? 'Sealed' : showWrapper ? 'Ready to open' : 'Open'
                return (
                  <li key={i} className={`draft-player${i === round ? ' is-self' : ''}`}>
                    <span className={`pack-thumb${i < round || (i === round && !showWrapper) ? ' is-open' : ''}`} style={thumb ? { backgroundImage: `url("${thumb}")` } : undefined} aria-hidden="true" />
                    <span className="draft-row__name">
                      <strong>Pack {i + 1}</strong>
                      <small>{state}</small>
                    </span>
                  </li>
                )
              })}
            </ol>
            <p className="draft-dim">You open one pack each round. Packs passed to you are already open.</p>
          </>
        ) : (
          <>
            <h2>Players</h2>
            {passTo && (
              <p className="draft-dim">
                Pack {round + 1} passes to the {side}, to {passTo}.
              </p>
            )}
            <ol className="draft-list">
              {seats.map((seat) => {
                const away = session.awaySeats.includes(seat)
                const hostPicking = session.autoPickingSeats.includes(seat)
                return (
                  <li key={seat} className={`draft-player${seat === mySeat ? ' is-self' : ''}${away ? ' is-away' : ''}`}>
                    <span className="draft-dot" style={{ backgroundColor: SEAT_COLORS[seat] }} aria-hidden="true" />
                    <span className="draft-row__name">
                      <strong>
                        {roster[seat]}
                        {seat === mySeat ? ' (you)' : ''}
                      </strong>
                      <small>{away ? (hostPicking ? 'Host is picking for them' : 'Disconnected. Packs wait for them.') : `Table ${Math.floor(seat / 2) + 1}`}</small>
                    </span>
                    {away && !hostPicking && session.role === 'host' ? (
                      <button
                        type="button"
                        className="draft-small"
                        title="Only if they aren't coming back: the host picks for this seat (best rarity, their colors) so everyone else can finish. Stops if they reconnect."
                        onClick={() => session.autoPickNow(seat)}
                      >
                        Pick for them
                      </button>
                    ) : (
                      <span className="draft-pill">{session.picksBySeat[seat] ?? 0} picked</span>
                    )}
                  </li>
                )
              })}
            </ol>
          </>
        )}
        <label className="draft-check">
          <input type="checkbox" checked={skip} onChange={(event) => toggleSkip(event.target.checked)} />
          Skip pack opening
        </label>
      </DraftPane>

      <DraftPane label="Pack">
        {session.role === 'guest' && session.status === 'connecting' && (
          <div className="draft-banner" role="status">
            <p>Lost connection to the host. Reconnecting… Your packs wait for you, and your picks are safe.</p>
          </div>
        )}
        {session.role === 'guest' && (session.status === 'closed' || session.status === 'error') && (
          <div className="draft-banner draft-banner--bad" role="alert">
            <p>
              Couldn't reach the host. If they're still drafting, try again to get your seat, packs and picks back. If the host has left, you can
              build a deck from your {picked} picks.
            </p>
            <button type="button" onClick={() => void session.retryConnection()}>
              Try again
            </button>
            <button type="button" onClick={session.finishWithCurrentPool}>
              Build with my picks
            </button>
          </div>
        )}
        {session.pickError && (
          <p className="search-status search-status--error" role="alert">
            {session.pickError}
          </p>
        )}

        <div className="draft-pane__head">
          <h2 aria-live="polite">{heading}</h2>
          {pack && !leaving && !showWrapper && !showPile && (
            <span className="draft-pill">{pack.cards.length === 1 ? '1 card left' : `${pack.cards.length} cards left`}</span>
          )}
          <span className="draft-pane__gap" />
          {!showWrapper && (
            <CardSizeToggle
              value={cardSize}
              onChange={(size) => {
                setCardSize(size)
                try {
                  localStorage.setItem(PICK_SIZE_KEY, size)
                } catch {
                  // Still applies for this draft.
                }
              }}
            />
          )}
        </div>

        {neighbours && !showWrapper && !showPile && (
          <div className="pass-lane" aria-hidden="true">
            {passesLeft && toLabel}
            <span className={arrives && pack ? 'is-arriving' : ''} key={gridKey}>
              {passesLeft ? `From ${passFrom} ←` : `→ From ${passFrom}`}
            </span>
            {!passesLeft && toLabel}
          </div>
        )}

        {showWrapper && pack && (
          <div className="pack-stage">
            <button type="button" className="pack-button" aria-label={`Tear open pack ${pack.round + 1}`} onClick={tearOpen} disabled={!!opening?.tearing}>
              <PackWrapper
                kind={kind}
                name={sourceName}
                cardCount={pack.cards.length}
                creature={wrappers[pack.round] ? art.snapshotFor(wrappers[pack.round]) : undefined}
                tearing={!!opening?.tearing}
              />
            </button>
            <strong>{opening?.tearing ? 'Opening…' : 'Click the pack to tear it open'}</strong>
          </div>
        )}

        {showPile && openingThis && (
          <div className="pack-pile">
            <button type="button" className="pack-pile__stack" aria-label="Turn over the next card" onClick={() => setOpening({ ...openingThis, shown: openingThis.shown + 1 })}>
              {Array.from({ length: Math.min(4, openingThis.cards.length - openingThis.shown) }, (_, i) => (
                <span key={i} className="pack-pile__back" style={{ inset: `${9 - i * 3}px ${i * 3}px ${3 + i * 3}px ${9 - i * 3}px` }} />
              ))}
              <span className="pack-pile__count">{openingThis.cards.length - openingThis.shown}</span>
            </button>
            <div>
              <strong>Click the stack to turn over a card</strong>
              <p className="draft-dim">{isSet ? 'The rare or mythic is the last card.' : 'Cube packs are shuffled, so anything can turn up.'}</p>
              <button type="button" onClick={() => setOpening({ ...openingThis, shown: openingThis.cards.length })}>
                Reveal all
              </button>
            </div>
          </div>
        )}

        {grid.length > 0 && (
          <ul key={gridKey} className={`pick-grid${leaving ? ' is-leaving' : ''}`} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${PICK_WIDTHS[cardSize]}px, 1fr))` }}>
            {grid.map((key, index) => {
              const { scryfallId, foil } = parseDraftCardKey(key)
              const rarity = rarityOf(scryfallId)
              const label = openingThis && isSet && rarity ? `${RARITY_NAMES[rarity] ?? ''}${foil ? ' foil' : ''}` : ''
              return (
                <li key={`${key}-${index}`} className={tileClass(index, key)} style={{ animationDelay: `${delayOf(index)}ms` }}>
                  <DraftCardTile cardKey={key} art={art} size="normal" verb={showPile ? undefined : 'Pick'} onClick={showPile ? undefined : () => pick(index)} />
                  {label && !leaving && <small className={`pick-tile__rarity is-${rarity}`}>{label}</small>}
                </li>
              )
            })}
          </ul>
        )}
        {!pack && !leaving && <p className="draft-dim">{passFrom ? `Waiting for a pack from ${passFrom}.` : 'Waiting for the next pack.'}</p>}
      </DraftPane>

      <PicksPanel pool={myPool} totalPicks={totalPicks} art={art} />
    </DraftShell>
  )
}

export default PickScreen
