import { useEffect, useRef, useState } from 'react'
import type { MatchTable } from '../../draft/matchTables'
import { useDraftCardArt, type DraftCardArt } from '../../hooks/useDraftCardArt'
import { useHoverPreview } from '../../hooks/useHoverPreview'
import { draftMatchPlayerId, draftSeatOfMatchPlayer, type PublicBoard, type PublicCard, type Seat } from '../../net/protocol'
import { useMultiplayer } from '../../net/useMultiplayer'
import { SEAT_COLORS } from '../playtest/podLayout'
import { isLand } from './draftCards'
import DraftShell, { DraftGroup, DraftPane, StatusNote } from './DraftShell'

type Props = {
  room: string
  /** The table as the draft sees it, or undefined once both players have left. */
  table: MatchTable | undefined
  mySeat: Seat
  myName: string
  nameOf: (seat: Seat) => string
  /** Whoever is sitting alone there now, with a seat free across from them. */
  openSeat: Seat | null
  deckReady: boolean
  playNext: boolean
  onPlayNext: (next: boolean) => void
  onSit: (seat: Seat) => void
  onTables: () => void
  onDeck: () => void
}

const REJOIN_MS = 1500

function countersText(card: PublicCard): string {
  const piles = (card.ptCounters ?? []).map((p) => `${p.power >= 0 ? '+' : ''}${p.power}/${p.toughness >= 0 ? '+' : ''}${p.toughness}`)
  return [...piles, ...(card.counters ?? []).map((c) => String(c.value))].join(' ')
}

function BoardCard({ card, art }: { card: PublicCard; art: DraftCardArt }) {
  const snapshot = card.faceDown ? undefined : art.snapshotFor(card.scryfallId)
  const back = card.showBackFace ? snapshot?.card_faces?.[1] : undefined
  const [hover] = useHoverPreview(snapshot ?? { id: '', oracle_id: '', name: '' }, card.showBackFace ? 'back' : 'front')
  const name = card.faceDown ? 'Face-down card' : (back?.name ?? snapshot?.name ?? 'Loading…')
  const image = card.faceDown ? undefined : (back?.image_uris?.normal ?? art.imageFor(card.scryfallId, 'normal'))
  const counters = countersText(card)
  return (
    <li className={card.tapped ? 'is-tapped' : undefined}>
      <div className="draft-card" role="img" aria-label={[name, card.tapped && 'tapped', counters && `counters ${counters}`].filter(Boolean).join(', ')} {...(snapshot ? hover : {})}>
        {image ? <img src={image} alt="" draggable={false} onError={() => art.reportImageError(card.scryfallId)} /> : <span className="draft-card__noimage">{name}</span>}
      </div>
      {counters && <span className="watch-board__counters">{counters}</span>}
    </li>
  )
}

/** One side of the match: what's on the table in front of them. Never their hand. */
function BoardSide({ board, art, isTurn, turn }: { board: PublicBoard; art: DraftCardArt; isTurn: boolean; turn: number | null }) {
  const lands = board.battlefield.filter((c) => !c.faceDown && isLand(art.snapshotFor(c.scryfallId)))
  const others = board.battlefield.filter((c) => !lands.includes(c))
  return (
    <section className={`draft-group draft-group--plain watch-side${isTurn ? ' is-turn' : ''}`} aria-label={board.name}>
      <div className="watch-side__head">
        <strong>{board.name}</strong>
        {isTurn && <span className="draft-pill draft-pill--mine">{turn === null ? 'Their turn' : `Turn ${turn}`}</span>}
        <span>Hand {board.handCount}</span>
        <span>Graveyard {board.graveyard?.length ?? 0}</span>
        {(board.exile?.length ?? 0) > 0 && <span>Exile {board.exile?.length}</span>}
      </div>
      {board.battlefield.length === 0 && <p className="draft-dim">No cards in play.</p>}
      {others.length > 0 && (
        <ul className="watch-board">
          {others.map((card) => (
            <BoardCard key={card.instanceId} card={card} art={art} />
          ))}
        </ul>
      )}
      {lands.length > 0 && (
        <ul className="watch-board watch-board--lands" aria-label="Lands">
          {lands.map((card) => (
            <BoardCard key={card.instanceId} card={card} art={art} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** Watching someone else's match: both boards and life totals, live, with nothing you can move.
 *  When a player leaves, the seat can be taken from here. */
function WatchMatch({ room, table, mySeat, myName, nameOf, openSeat, deckReady, playNext, onPlayNext, onSit, onTables, onDeck }: Props) {
  const playerIdRef = useRef(draftMatchPlayerId(mySeat, crypto.randomUUID()))
  const { status, statusDetail, seat, boards, activeSeat, podTurn, join, leave } = useMultiplayer({ playerId: playerIdRef.current, name: myName, deckFormat: 'limited' })
  const [seatedByMistake, setSeatedByMistake] = useState(false)
  const [tries, setTries] = useState(0)
  const open = table !== undefined

  // Join on arrival, and again whenever the room drops: it closes with whoever opened it, and the
  // player still there reopens it a moment later.
  const lost = status === 'idle' || status === 'closed' || status === 'error' || (status === 'connecting' && /^Reconnecting to the game \(/.test(statusDetail ?? ''))
  useEffect(() => {
    if (!lost || !open || seatedByMistake) return
    const timer = window.setTimeout(
      () => {
        leave()
        join(room, { watch: true }).catch(() => setTries((n) => n + 1))
      },
      tries === 0 && status === 'idle' ? 0 : REJOIN_MS,
    )
    return () => window.clearTimeout(timer)
  }, [lost, open, seatedByMistake, room, join, leave, tries, status])

  // A player on an older version doesn't know about watching and hands out the open seat instead.
  // Give it straight back rather than sit in someone's match.
  useEffect(() => {
    if (seat === null) return
    leave()
    setSeatedByMistake(true)
  }, [seat, leave])

  const sides = [...boards.values()].sort((a, b) => a.seat - b.seat)
  const art = useDraftCardArt(sides.flatMap((b) => b.battlefield.filter((c) => !c.faceDown).map((c) => c.scryfallId)))
  const players = table?.players ?? []
  const title = players.length > 0 ? `Watching ${players.map(nameOf).join(' and ')}` : 'Watching a match'
  const turnBoard = sides.find((b) => b.seat === activeSeat)
  const connected = status === 'connected'

  let note: { tone: 'good' | 'info' | 'warn' | 'plain'; text: string }
  if (seatedByMistake) note = { tone: 'warn', text: "This match can't be watched, because a player there has an older version of DoubleStrike." }
  else if (!open) note = { tone: 'plain', text: 'This match is over. Both players have left the table.' }
  else if (openSeat !== null) note = { tone: 'info', text: playNext ? "A seat opened, and you're next." : 'A seat opened. You can sit down.' }
  else if (!connected) note = { tone: 'plain', text: 'Connecting to the table…' }
  else if (playNext) note = { tone: 'good', text: "You're next when a seat opens." }
  else note = { tone: 'good', text: turnBoard ? `Match in progress. It's ${turnBoard.name}'s turn.` : 'Match in progress.' }

  const watchers = [mySeat, ...(table?.watchers ?? []).filter((s) => s !== mySeat)]

  return (
    <DraftShell
      title={title}
      step={3}
      actions={
        <>
          <button type="button" onClick={onTables}>
            All tables
          </button>
          <button type="button" onClick={onDeck}>
            Back to my deck
          </button>
        </>
      }
    >
      <DraftPane label="Match">
        <div className="watch-life" role="group" aria-label="Life totals">
          {sides.map((board) => {
            const draftSeat = draftSeatOfMatchPlayer(board.playerId)
            const isTurn = board.seat === activeSeat
            return (
              <div key={board.playerId} className={`watch-life__player${isTurn ? ' is-turn' : ''}`}>
                <span className="draft-dot" style={draftSeat !== null ? { backgroundColor: SEAT_COLORS[draftSeat] } : undefined} aria-hidden="true" />
                <span className="draft-row__name">
                  <strong>{board.name}</strong>
                  <small>{openSeat !== null ? 'Waiting for an opponent' : `${isTurn ? 'Their turn · ' : ''}Poison ${board.poison}`}</small>
                </span>
                <span className="watch-life__total">
                  <span className="draft-caption">Life</span>
                  <strong>{board.life}</strong>
                </span>
              </div>
            )
          })}
          {openSeat !== null && sides.length < 2 && (
            <div className="watch-life__player is-empty">
              <span className="draft-row__name">
                <strong>Open seat</strong>
                <small>Nobody sitting here</small>
              </span>
              <span className="watch-life__total">
                <span className="draft-caption">Life</span>
                <strong>–</strong>
              </span>
            </div>
          )}
        </div>
        {sides.map((board) => (
          <BoardSide key={board.playerId} board={board} art={art} isTurn={board.seat === activeSeat && openSeat === null} turn={podTurn} />
        ))}
        {openSeat !== null && (
          <div className="watch-open">
            <strong>This seat is open</strong>
            <p className="draft-dim">{deckReady ? `${nameOf(openSeat)} is ready for another opponent.` : 'Your deck needs 40 cards before you can sit down.'}</p>
            <button type="button" className="draft-primary" disabled={!deckReady} onClick={() => onSit(openSeat)}>
              Sit down and play {nameOf(openSeat)}
            </button>
          </div>
        )}
        {sides.length === 0 && openSeat === null && <p className="draft-dim">{open && !seatedByMistake ? 'Loading the table…' : 'Go to All tables to find another match.'}</p>}
      </DraftPane>
      <DraftPane label="Watching" side="right">
        <h2>Watching</h2>
        <StatusNote tone={note.tone}>{note.text}</StatusNote>
        {open && (
          <div className="watch-choice" role="radiogroup" aria-label="When a seat opens">
            <span className="draft-caption">When a seat opens</span>
            <button type="button" role="radio" aria-checked={!playNext} onClick={() => onPlayNext(false)}>
              <strong>Keep watching</strong>
              <small>Stay here and see who plays next.</small>
            </button>
            <button type="button" role="radio" aria-checked={playNext} disabled={!deckReady} onClick={() => onPlayNext(true)}>
              <strong>Play next</strong>
              <small>{deckReady ? 'Get asked to sit down first.' : 'Your deck needs 40 cards first.'}</small>
            </button>
          </div>
        )}
        <DraftGroup id="watchers" title="Also here" count={watchers.length}>
          <ul className="draft-list">
            {watchers.map((s) => (
              <li key={s} className="draft-row">
                <span className="draft-dot" style={{ backgroundColor: SEAT_COLORS[s] }} aria-hidden="true" />
                <span className="draft-row__name">
                  {nameOf(s)}
                  {s === mySeat ? ' (you)' : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="draft-dim">The players can see who is watching.</p>
        </DraftGroup>
        <p className="draft-dim">Hands stay hidden. You see only what is on the table, and you can't move anything.</p>
      </DraftPane>
    </DraftShell>
  )
}

export default WatchMatch
