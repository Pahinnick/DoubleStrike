import { useEffect, useRef, useState } from 'react'
import { opponentSeatOf } from '../../draft/draftEngine'
import { matchTables, openSeatAt } from '../../draft/matchTables'
import { useDraftSession } from '../../draft/useDraftSession'
import { LIMITED_MIN_DECK_SIZE } from '../../engine/legality'
import { matchRoomCode, type Seat } from '../../net/protocol'
import { useProfiles } from '../../state/ProfileContext'
import PlaytestView, { type TableGame } from '../playtest/PlaytestView'
import ConfirmModal from '../shared/ConfirmModal'
import CubeScreen from './CubeScreen'
import DraftDeckBuilder, { type DraftMatchEntry } from './DraftDeckBuilder'
import DraftRoom from './DraftRoom'
import DraftStart from './DraftStart'
import DraftTables from './DraftTables'
import PickScreen from './PickScreen'
import WatchMatch from './WatchMatch'
import './draft.css'

type Props = {
  onClose: () => void
}

/** The game table currently open inside Draft mode. `key` remounts it for each new match. */
type OpenMatch = { opponentSeat: Seat | null; key: number }

/** Where we are once the draft is over and no match is open. */
type AfterDraft = { screen: 'deck' } | { screen: 'tables' } | { screen: 'watch'; room: string }

/** Draft mode's top-level view, and home base for the whole event: room (three 1v1 tables, set
 *  or cube) → picks → building a Limited deck from your pool → matches. The game table opens
 *  *inside* this view ("Back to draft" returns here), so the draft connection — and with it who's
 *  free, waiting or playing — lasts until the player leaves the draft. */
function DraftView({ onClose }: Props) {
  const { activeProfileId, profiles } = useProfiles()
  const playerName = profiles.find((p) => p.id === activeProfileId)?.name ?? 'Player'
  const playerIdRef = useRef<string>(crypto.randomUUID())
  const [cubeScreen, setCubeScreen] = useState<{ cubeId: string | null } | null>(null)
  /** A cube to pick in the room we're in or about to open. */
  const [cubeRequest, setCubeRequest] = useState<{ id: string; at: number } | null>(null)
  // Bumped whenever the cube screen closes, so lists fetched before it pick up what changed there.
  const [cubesVersion, setCubesVersion] = useState(0)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [match, setMatch] = useState<OpenMatch | null>(null)
  const [playedSeats, setPlayedSeats] = useState<Seat[]>([])
  const [after, setAfter] = useState<AfterDraft>({ screen: 'deck' })
  const [deckTotal, setDeckTotal] = useState(0)
  /** The match room whose next open seat we've asked for. */
  const [nextRoom, setNextRoom] = useState<string | null>(null)

  const session = useDraftSession(playerIdRef.current, playerName)
  const { phase, matchStatuses, awaySeats, reportMatchStatus } = session

  const mySeat = session.seat
  const nameOf = (seat: Seat) => session.roster[seat] ?? `Seat ${seat + 1}`
  // A dev-mode bot (or a player the host took over picking for) drafts but can't play a match.
  const isBot = (seat: Seat) => session.autoPickingSeats.includes(seat) && !awaySeats.includes(seat)
  // Everyone else from the draft who can play a match.
  const otherPlayers = Object.entries(session.roster)
    .map(([seat, name]) => ({ seat: Number(seat) as Seat, name: name ?? 'Player' }))
    .filter((p) => p.seat !== mySeat && !isBot(p.seat))
    .sort((a, b) => a.seat - b.seat)
  const deckReady = deckTotal >= LIMITED_MIN_DECK_SIZE

  /** Every table but our own. */
  const tables = matchTables(matchStatuses, awaySeats).filter((table) => mySeat === null || !table.players.includes(mySeat))

  /** What each other player is doing right now, and what we can do about it. */
  const matches: DraftMatchEntry[] = otherPlayers.map(({ seat, name }) => {
    const entry = { seat, name, away: awaySeats.includes(seat), played: playedSeats.includes(seat), room: null }
    if (entry.away) return { ...entry, activity: 'Disconnected', action: 'play' }
    const table = tables.find((t) => t.players.includes(seat))
    if (!table) {
      const watching = matchStatuses[seat]?.watching !== undefined
      return { ...entry, activity: watching ? 'Watching a match' : 'Building their deck', action: 'play' }
    }
    if (table.full) {
      const other = table.players.find((s) => s !== seat)
      return { ...entry, activity: other === undefined ? 'Playing' : `Playing ${nameOf(other)}`, action: table.room ? 'watch' : 'play', room: table.room }
    }
    if (table.waitingFor === mySeat) return { ...entry, activity: 'Waiting for you at the table', action: 'join' }
    return { ...entry, activity: table.waitingFor === null ? 'At a table, free to play' : `Waiting for ${nameOf(table.waitingFor)}`, action: 'sit' }
  })

  /** Where a match against `target` happens: the table they're already at (we take its open
   *  seat, or wait in the room for one), else a fresh room for the two of us. */
  function roomFor(target: Seat): string {
    const status = matchStatuses[target]
    if (status && status.state !== 'building' && status.room && !awaySeats.includes(target)) return status.room
    return matchRoomCode(session.roomCode ?? '', mySeat ?? 0, target)
  }

  function enterMatch(opponent: Seat | null) {
    setNextRoom(null)
    setAfter({ screen: 'deck' })
    setMatch({ opponentSeat: opponent, key: Date.now() })
    if (opponent !== null) setPlayedSeats((prev) => (prev.includes(opponent) ? prev : [...prev, opponent]))
    reportMatchStatus({ state: 'waiting', opponentSeat: opponent })
  }

  function backToDraft() {
    setMatch(null)
    setAfter({ screen: otherPlayers.length > 0 ? 'tables' : 'deck' })
  }

  // Keep everyone told what we're doing whenever we're not at a table ourselves (the game table
  // reports for itself while it's open).
  const watching = after.screen === 'watch' ? after.room : null
  const atTable = match !== null
  useEffect(() => {
    if (phase !== 'complete' || atTable) return
    reportMatchStatus({ state: 'building', opponentSeat: null, ...(watching ? { watching } : {}), ...(nextRoom ? { next: nextRoom } : {}) })
  }, [phase, atTable, watching, nextRoom, reportMatchStatus])

  // "Play next": the table we're waiting on, and whether its seat has come free.
  const nextTable = nextRoom ? tables.find((t) => t.room === nextRoom) : undefined
  const offeredSeat = nextRoom && !atTable ? openSeatAt(nextTable, matchStatuses) : null
  const nextGone = nextRoom !== null && nextTable === undefined
  useEffect(() => {
    if (nextGone) setNextRoom(null)
  }, [nextGone])

  function exit() {
    session.leave()
    onClose()
  }

  function handleLeave() {
    // Leaving mid-draft abandons everyone's packs; leaving afterwards drops you out of the
    // group's matches — make sure either is intended.
    if (phase === 'drafting' || (phase === 'complete' && otherPlayers.length > 0)) setConfirmLeave(true)
    else exit()
  }

  const inRoom = session.status === 'connected'

  function draftCube(cubeId: string) {
    setCubeScreen(null)
    setCubesVersion((v) => v + 1)
    setCubeRequest({ id: cubeId, at: Date.now() })
    // Already hosting: the room just switches to this cube. Otherwise open one.
    if (!inRoom) void session.host().catch(() => undefined)
  }

  const watchersOf = (room: string) => matchTables(matchStatuses, awaySeats).find((t) => t.room === room)?.watchers.map(nameOf) ?? []
  const tableGame: TableGame | null =
    match && session.roomCode && mySeat !== null
      ? { draftCode: session.roomCode, mySeat, players: otherPlayers, opponentSeat: match.opponentSeat, roomFor, watchersOf }
      : null

  const sourceName = session.config?.source.name ?? 'Draft'
  const watchedTable = watching ? tables.find((t) => t.room === watching) : undefined

  /** The deck screen's main button: whoever's waiting for us, else our tablemate, else the rest. */
  function primaryAction(): { label: string; run: () => void; needsDeck: boolean } {
    const waiting = matches.find((m) => m.action === 'join')
    if (waiting) return { label: `Join ${waiting.name}`, run: () => enterMatch(waiting.seat), needsDeck: true }
    const tablemate = mySeat !== null ? matches.find((m) => m.seat === opponentSeatOf(mySeat)) : undefined
    if (tablemate && !tablemate.played && !tablemate.away && tablemate.action !== 'watch') {
      return { label: `Play ${tablemate.name}`, run: () => enterMatch(tablemate.seat), needsDeck: true }
    }
    if (matches.length > 0) return { label: 'See all tables', run: () => setAfter({ screen: 'tables' }), needsDeck: false }
    return { label: 'Go to the game table', run: () => enterMatch(null), needsDeck: true }
  }

  return (
    <>
      {phase === 'lobby' && cubeScreen && (
        <CubeScreen
          profileId={activeProfileId}
          initialCubeId={cubeScreen.cubeId}
          inRoom={inRoom}
          onBack={() => {
            setCubeScreen(null)
            setCubesVersion((v) => v + 1)
          }}
          onDraft={draftCube}
        />
      )}
      {phase === 'lobby' && !inRoom && !cubeScreen && (
        <DraftStart
          profileId={activeProfileId}
          session={session}
          onClose={exit}
          onHost={() => {
            setCubeRequest(null)
            void session.host().catch(() => undefined)
          }}
          onEditCube={(cubeId) => setCubeScreen({ cubeId })}
          onDraftCube={draftCube}
        />
      )}
      {phase === 'lobby' && inRoom && (
        <DraftRoom
          profileId={activeProfileId}
          session={session}
          hidden={cubeScreen !== null}
          cubeRequest={cubeRequest}
          cubesVersion={cubesVersion}
          onNewCube={() => setCubeScreen({ cubeId: null })}
          onLeave={session.leave}
        />
      )}

      {phase === 'drafting' && <PickScreen session={session} onLeave={handleLeave} />}

      {/* Kept mounted (just hidden) behind the tables and during a match: it owns the drafted deck. */}
      {phase === 'complete' && (
        <DraftDeckBuilder
          hidden={atTable || after.screen !== 'deck'}
          pool={session.myPool}
          config={session.config}
          matches={matches}
          primary={primaryAction()}
          onDeckTotal={setDeckTotal}
          onPlay={enterMatch}
          onWatch={(room) => setAfter({ screen: 'watch', room })}
          onTables={() => setAfter({ screen: 'tables' })}
          onLeave={handleLeave}
        />
      )}
      {phase === 'complete' && !atTable && after.screen === 'tables' && (
        <DraftTables
          sourceName={sourceName}
          tables={tables}
          mySeat={mySeat}
          nameOf={nameOf}
          matches={matches}
          deckTotal={deckTotal}
          nextRoom={nextRoom}
          onSit={enterMatch}
          onWatch={(room) => setAfter({ screen: 'watch', room })}
          onNext={setNextRoom}
          onBack={() => setAfter({ screen: 'deck' })}
        />
      )}
      {phase === 'complete' && !atTable && after.screen === 'watch' && mySeat !== null && (
        <WatchMatch
          key={after.room}
          room={after.room}
          table={watchedTable}
          mySeat={mySeat}
          myName={playerName}
          nameOf={nameOf}
          openSeat={openSeatAt(watchedTable, matchStatuses)}
          deckReady={deckReady}
          playNext={nextRoom === after.room}
          onPlayNext={(next) => setNextRoom(next ? after.room : null)}
          onSit={enterMatch}
          onTables={() => setAfter({ screen: 'tables' })}
          onDeck={() => setAfter({ screen: 'deck' })}
        />
      )}

      {offeredSeat !== null && deckReady && (
        <ConfirmModal
          title="A seat opened"
          message={`You asked to play next. ${nameOf(offeredSeat)} is at the table and ready for an opponent.`}
          confirmLabel={`Play ${nameOf(offeredSeat)}`}
          cancelLabel="Not now"
          harmless
          onConfirm={() => enterMatch(offeredSeat)}
          onCancel={() => setNextRoom(null)}
        />
      )}
      {confirmLeave && (
        <ConfirmModal
          title="Leave the draft?"
          confirmLabel="Leave draft"
          message={
            phase === 'complete'
              ? "You'll leave this draft group and can't start new matches with them. Your deck stays in My Decks."
              : session.role === 'host'
                ? 'The draft is still in progress, and it runs on your app, so leaving ends it for everyone. Their picks so far can still be built into decks.'
                : "The draft is still in progress. Leaving gives up your seat: your packs will wait until the host picks for you, and your picks so far won't be saved."
          }
          onConfirm={exit}
          onCancel={() => setConfirmLeave(false)}
        />
      )}

      {tableGame && match && (
        <PlaytestView key={match.key} tableGame={tableGame} closeLabel="Back to draft" onClose={backToDraft} onDraftMatchStatus={reportMatchStatus} />
      )}
    </>
  )
}

export default DraftView
