import type { ReactNode } from 'react'
import type { MatchTable } from '../../draft/matchTables'
import { LIMITED_MIN_DECK_SIZE } from '../../engine/legality'
import type { Seat } from '../../net/protocol'
import { SEAT_COLORS } from '../playtest/podLayout'
import type { DraftMatchEntry } from './DraftDeckBuilder'
import DraftShell, { DraftGroup, DraftPane, StatTile, StatusNote } from './DraftShell'

type Props = {
  sourceName: string
  tables: MatchTable[]
  mySeat: Seat | null
  nameOf: (seat: Seat) => string
  /** Everyone else from the draft who can play a match. */
  matches: DraftMatchEntry[]
  deckTotal: number
  /** The match room we've asked for the next seat in. */
  nextRoom: string | null
  onSit: (seat: Seat) => void
  onWatch: (room: string) => void
  onNext: (room: string | null) => void
  onBack: () => void
}

/** Every match table in the draft: sit at an open seat, ask for the next one, or watch. */
function DraftTables({ sourceName, tables, mySeat, nameOf, matches, deckTotal, nextRoom, onSit, onWatch, onNext, onBack }: Props) {
  const short = LIMITED_MIN_DECK_SIZE - deckTotal
  const ready = short <= 0
  const seated = new Set(tables.flatMap((table) => table.players))
  const notSeated = matches.filter((m) => !seated.has(m.seat))
  const nextTable = tables.findIndex((table) => table.room !== null && table.room === nextRoom)

  function renderTable(table: MatchTable, index: number) {
    const [first, second] = table.players
    const { room } = table
    const names = table.players.map(nameOf).join(' and ')
    const forMe = !table.full && table.waitingFor === mySeat
    const isNext = room !== null && room === nextRoom

    let pill: ReactNode
    let say: string
    if (table.full) {
      pill = <span className="draft-pill draft-pill--good">Playing</span>
      say = isNext ? "You're next. You'll be asked to sit down when a seat opens." : 'Both seats are taken.'
    } else if (forMe) {
      pill = <span className="draft-pill draft-pill--mine">Waiting for you</span>
      say = `${nameOf(first)} picked you as their opponent.`
    } else {
      pill = <span className="draft-pill">Open seat</span>
      say = table.waitingFor === null ? `${nameOf(first)} will play anyone.` : `${nameOf(first)} is waiting for ${nameOf(table.waitingFor)}, but anyone can sit down.`
    }
    if (table.watchers.length > 0) say += ` ${table.watchers.length} watching.`

    return (
      <section key={room ?? `alone-${first}`} className="draft-group draft-group--plain" aria-label={`Table ${index + 1}`}>
        <h3 className="draft-table__head">
          <span>Table {index + 1}</span>
          <span className="draft-rule" aria-hidden="true" />
          {pill}
        </h3>
        <div className="draft-seats">
          {[first, second].map((seat, i) =>
            seat === undefined ? (
              <div key={`open-${i}`} className="draft-seat is-open">
                <strong>Open seat</strong>
              </div>
            ) : (
              <div key={seat} className="draft-seat">
                <span className="draft-dot" style={{ backgroundColor: SEAT_COLORS[seat] }} aria-hidden="true" />
                <strong>{nameOf(seat)}</strong>
                <small>{table.full ? 'Playing' : 'Waiting'}</small>
              </div>
            ),
          )}
        </div>
        <div className="draft-table__foot">
          <p className="draft-dim">{say}</p>
          {!table.full && (
            <button type="button" className={forMe ? 'draft-primary' : undefined} disabled={!ready} aria-label={`Sit down with ${nameOf(first)}`} onClick={() => onSit(first)}>
              {forMe ? `Join ${nameOf(first)}` : 'Sit down'}
            </button>
          )}
          {table.full && room && (
            <button type="button" className={isNext ? 'is-on' : undefined} aria-pressed={isNext} disabled={!ready && !isNext} aria-label={`Play next at table ${index + 1}`} onClick={() => onNext(isNext ? null : room)}>
              Play next
            </button>
          )}
          {room && (
            <button type="button" aria-label={`Watch ${names}`} onClick={() => onWatch(room)}>
              Watch
            </button>
          )}
        </div>
      </section>
    )
  }

  return (
    <DraftShell
      title={`Draft · ${sourceName}`}
      step={3}
      actions={
        <button type="button" onClick={onBack}>
          Back to my deck
        </button>
      }
    >
      <DraftPane label="You" side="left">
        <h2>You</h2>
        <StatusNote tone={ready ? 'good' : 'warn'}>
          {!ready
            ? `Add ${short} more ${short === 1 ? 'card' : 'cards'} to play.${tables.length > 0 ? ' You can watch now.' : ''}`
            : nextRoom
              ? nextTable >= 0
                ? `Next in line at table ${nextTable + 1}.`
                : 'Next in line for a seat.'
              : 'Ready to play.'}
        </StatusNote>
        <div className="draft-tiles">
          <StatTile label="Your deck" value={`${deckTotal} / ${LIMITED_MIN_DECK_SIZE}`} />
          <StatTile label="Played" value={`${matches.filter((m) => m.played).length} of ${matches.length}`} />
        </div>
        <button type="button" onClick={onBack}>
          Edit my deck
        </button>
        {nextRoom && (
          <button type="button" onClick={() => onNext(null)}>
            Stop waiting
          </button>
        )}
      </DraftPane>
      <DraftPane label="Tables">
        <h2>Tables</h2>
        <p className="draft-dim">
          {tables.length > 0 ? 'Sit at an open seat to play, or watch a match in progress.' : 'Nobody is at a table yet. Open one and wait for someone to join you.'}
        </p>
        {tables.map(renderTable)}
        {notSeated.length > 0 && (
          <DraftGroup id="not-seated" title="Not at a table" count={`${notSeated.length} ${notSeated.length === 1 ? 'player' : 'players'}`}>
            <ul className="draft-list">
              {notSeated.map((m) => (
                <li key={m.seat} className={`draft-player${m.away ? ' is-away' : ''}`}>
                  <span className="draft-dot" style={{ backgroundColor: SEAT_COLORS[m.seat] }} aria-hidden="true" />
                  <span className="draft-row__name">
                    <strong>{m.name}</strong>
                    <small>{m.activity}</small>
                  </span>
                  <button type="button" className="draft-small" disabled={!ready || m.away} aria-label={`Open a table and wait for ${m.name}`} onClick={() => onSit(m.seat)}>
                    Open a table and wait
                  </button>
                </li>
              ))}
            </ul>
          </DraftGroup>
        )}
      </DraftPane>
    </DraftShell>
  )
}

export default DraftTables
