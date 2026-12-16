import { useEffect, useMemo, useState } from 'react'
import { getCardsByIdentifiers } from '../../api/scryfall'
import type { ScryfallCard } from '../../api/scryfallTypes'
import { toAutoPickInfo, type AutoPickInfo } from '../../draft/autoPick'
import { boosterLabelOf, buildSetPacks, buildSoloSetPacks, packSizeOf, recipeFor } from '../../draft/boosters'
import { DRAFT_TABLE_COUNT } from '../../draft/draftEngine'
import { buildPacks, buildSoloCubePacks, cubeSizeProblem } from '../../draft/packBuilder'
import { wrapperArtForCube, wrapperArtForSet } from '../../draft/packArt'
import { listDraftableSets, loadSetBoosterPool, type DraftableSet } from '../../draft/setPool'
import type { CubeSummary, DraftConfig, DraftPackState } from '../../draft/types'
import { DRAFT_MIN_PLAYERS, type DraftSession } from '../../draft/useDraftSession'
import { useProfileSettings } from '../../hooks/useProfileSettings'
import type { Seat } from '../../net/protocol'
import { saveSnapshots } from '../../storage/cardCache'
import { listCubes, loadCube } from '../../storage/cubeRepository'
import { PrivacyNotice } from '../playtest/MultiplayerModal'
import { SEAT_COLORS } from '../playtest/podLayout'
import DraftShell, { DraftGroup, DraftPane, StatTile, StatusNote, Stepper } from './DraftShell'

type Props = {
  profileId: string
  session: DraftSession
  hidden: boolean
  /** A cube to start with picked — from "Draft" on a cube. `at` changes on every such request. */
  cubeRequest: { id: string; at: number } | null
  /** Bumped when a cube may have been added or changed, so the list here refetches. */
  cubesVersion: number
  onNewCube: () => void
  onLeave: () => void
}

/** Bots are a testing aid for drafting alone: on in `npm run dev`, and in a packaged test build made
 *  with `VITE_DRAFT_BOTS=true` set at build time. A normal release build leaves them out — drafts
 *  are friends-only. */
const DEV_BOTS = import.meta.env.DEV || import.meta.env.VITE_DRAFT_BOTS === 'true'

const DEFAULT_CUBE_PACK_SIZE = 15
const MAX_CUBE_PACK_SIZE = 20
const DEFAULT_PACKS_PER_PLAYER = 3
const MAX_PACKS_PER_PLAYER = 6

/** The room before the draft starts: who sits where, which packs, and the code to share. */
function DraftRoom({ profileId, session, hidden, cubeRequest, cubesVersion, onNewCube, onLeave }: Props) {
  const { cardCacheEnabled } = useProfileSettings()
  const [sourceKind, setSourceKind] = useState<'set' | 'cube'>(cubeRequest ? 'cube' : 'set')
  const [sets, setSets] = useState<DraftableSet[] | null>(null)
  const [setsError, setSetsError] = useState<string | null>(null)
  const [setsTries, setSetsTries] = useState(0)
  const [query, setQuery] = useState('')
  const [setCode, setSetCode] = useState('')
  const [cubes, setCubes] = useState<CubeSummary[]>([])
  const [cubeId, setCubeId] = useState(cubeRequest?.id ?? '')
  const [cubePackSize, setCubePackSize] = useState(DEFAULT_CUBE_PACK_SIZE)
  const [packsPerPlayer, setPacksPerPlayer] = useState(DEFAULT_PACKS_PER_PLAYER)
  const [startStatus, setStartStatus] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const isHost = session.role === 'host'

  useEffect(() => {
    if (!cubeRequest) return
    setSourceKind('cube')
    setCubeId(cubeRequest.id)
  }, [cubeRequest])

  useEffect(() => {
    let cancelled = false
    void listCubes(profileId).then((list) => {
      if (cancelled) return
      setCubes(list)
      setCubeId((prev) => (list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? '')))
    })
    return () => {
      cancelled = true
    }
  }, [profileId, cubesVersion])

  // Only the host picks the packs, so only the host needs Scryfall's set list.
  useEffect(() => {
    if (!isHost || sets !== null) return
    let cancelled = false
    listDraftableSets()
      .then((list) => {
        if (cancelled) return
        setSets(list)
        setSetCode((prev) => prev || (list[0]?.code ?? ''))
      })
      .catch(() => {
        if (!cancelled) setSetsError("Couldn't load the set list from Scryfall. Check your connection.")
      })
    return () => {
      cancelled = true
    }
  }, [isHost, sets, setsTries])

  const filteredSets = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sets ?? []
    return (sets ?? []).filter((set) => set.name.toLowerCase().includes(q) || set.code.toLowerCase() === q || set.releasedAt.startsWith(q))
  }, [sets, query])

  const seats = Object.keys(session.roster)
    .map((s) => Number(s) as Seat)
    .sort((a, b) => a - b)
  const nameOf = (seat: Seat) => (seat === session.seat ? 'You' : (session.roster[seat] ?? 'Player'))
  const lonely = seats.filter((seat) => session.roster[(seat % 2 === 0 ? seat + 1 : seat - 1) as Seat] === undefined)
  const solo = seats.length === 1

  const selectedSet = sets?.find((set) => set.code === setCode)
  const selectedCube = cubes.find((cube) => cube.id === cubeId)
  const recipe = selectedSet ? recipeFor(selectedSet.code, selectedSet.boosterType) : null

  /** What's chosen so far, in the shape the draft will use — shown to everyone in the room. */
  const choice: DraftConfig | null = useMemo(() => {
    if (sourceKind === 'cube') {
      return selectedCube ? { source: { kind: 'cube', cubeId: selectedCube.id, name: selectedCube.name }, packSize: cubePackSize, packsPerPlayer } : null
    }
    if (!selectedSet) return null
    return {
      source: { kind: 'set', setCode: selectedSet.code, name: selectedSet.name, boosterType: selectedSet.boosterType },
      packSize: packSizeOf(recipeFor(selectedSet.code, selectedSet.boosterType)),
      packsPerPlayer,
    }
  }, [sourceKind, selectedCube, selectedSet, cubePackSize, packsPerPlayer])

  // Share each change with the room; again whenever someone arrives, so they see it too.
  const rosterKey = seats.join()
  const { shareConfig } = session
  useEffect(() => {
    if (isHost && choice) shareConfig(choice)
  }, [isHost, choice, shareConfig, rosterKey])

  // A failed start is old news once the packs or players change.
  useEffect(() => setStartError(null), [choice, rosterKey])

  const shown = isHost ? choice : session.config
  const sizeProblem =
    isHost && sourceKind === 'cube' && selectedCube && seats.length > 0
      ? cubeSizeProblem(selectedCube.name, selectedCube.cardCount, { packSize: cubePackSize, packsPerPlayer, seats })
      : null
  const canStart = isHost && seats.length >= DRAFT_MIN_PLAYERS && choice !== null && sizeProblem === null && startStatus === null

  async function handleStart() {
    if (!canStart) return
    setStartError(null)
    const dealTo = session.seatedSeats()
    const soloSeat = dealTo.length === 1 ? dealTo[0] : null
    try {
      let rounds: DraftPackState[][]
      let config: DraftConfig
      // Rarity/colors per card, used only if the host later chooses to pick for a player who
      // isn't coming back (see useDraftSession's autoPickNow).
      let autoPickInfo: AutoPickInfo = {}
      // A lone drafter is handed these instead of their own pack back (see buildSoloReserve).
      let soloReserve: DraftPackState[][] | undefined
      if (sourceKind === 'set') {
        const set = selectedSet as DraftableSet
        setStartStatus(`Loading ${set.name}…`)
        const { pool, cards } = await loadSetBoosterPool(set)
        setStartStatus('Making packs…')
        // The host renders its own packs straight from the cache; guests fetch theirs on demand.
        if (cardCacheEnabled) await saveSnapshots(cards)
        if (soloSeat !== null) {
          const built = buildSoloSetPacks(pool, packsPerPlayer, soloSeat)
          rounds = built.rounds
          soloReserve = built.reserve
        } else {
          rounds = buildSetPacks(pool, packsPerPlayer, dealTo)
        }
        autoPickInfo = toAutoPickInfo(cards)
        config = {
          source: { kind: 'set', setCode: set.code, name: set.name, boosterType: set.boosterType },
          packSize: packSizeOf(pool.recipe),
          packsPerPlayer,
          wrapperArt: wrapperArtForSet(set.code, cards),
        }
      } else {
        setStartStatus('Loading cube…')
        const cube = await loadCube(profileId, cubeId)
        if (!cube) throw new Error("Couldn't load that cube. Try again.")
        const have = cube.cards.reduce((sum, c) => sum + c.quantity, 0)
        const problem = cubeSizeProblem(cube.name, have, { packSize: cubePackSize, packsPerPlayer, seats: dealTo })
        if (problem) throw new Error(problem)
        if (soloSeat !== null) {
          const built = buildSoloCubePacks(cube.cards, { packSize: cubePackSize, packsPerPlayer, seat: soloSeat })
          rounds = built.rounds
          soloReserve = built.reserve
        } else {
          rounds = buildPacks(cube.cards, { packSize: cubePackSize, packsPerPlayer, seats: dealTo })
        }
        let cards: ScryfallCard[] = []
        try {
          cards = await getCardsByIdentifiers(cube.cards.map((c) => ({ id: c.scryfallId })))
        } catch {
          // Optional: without it a host-made pick takes each pack's first card, and wrappers are plain.
        }
        autoPickInfo = toAutoPickInfo(cards)
        config = {
          source: { kind: 'cube', cubeId: cube.id, name: cube.name },
          packSize: cubePackSize,
          packsPerPlayer,
          wrapperArt: wrapperArtForCube(cards),
        }
      }
      if (!session.startDraft(rounds, config, { autoPickInfo, soloReserve })) {
        throw new Error('Someone joined, left or changed seats while the packs were being made. Press Start again.')
      }
    } catch (err) {
      // fetch reports any network trouble as a TypeError ("Failed to fetch"), which helps nobody.
      const offline = err instanceof TypeError
      setStartError(
        offline || !(err instanceof Error) ? "Couldn't load the cards from Scryfall. Check your connection, wait a moment, then press Start again." : err.message,
      )
    } finally {
      setStartStatus(null)
    }
  }

  function copyCode() {
    if (!session.roomCode) return
    navigator.clipboard?.writeText(session.roomCode).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1500)
      },
      () => {},
    )
  }

  let note: { tone: 'good' | 'warn' | 'bad' | 'plain'; text: string }
  if (startError) note = { tone: 'bad', text: startError }
  else if (startStatus) note = { tone: 'plain', text: startStatus }
  else if (!isHost) note = { tone: 'plain', text: 'Waiting for the host to start the draft.' }
  else if (sizeProblem) note = { tone: 'bad', text: sizeProblem }
  else if (!choice) note = { tone: 'plain', text: sourceKind === 'cube' ? 'Add a cube to draft it.' : 'Choose the packs to draft.' }
  else if (solo) note = { tone: 'plain', text: "You're on your own here. Share the code, or start a solo draft." }
  else if (lonely.length > 0) {
    const names = lonely.map(nameOf).join(' and ')
    const you = session.seat !== null && lonely.includes(session.seat)
    note = { tone: 'warn', text: `${names} ${lonely.length > 1 || you ? 'have' : 'has'} no opponent at ${you ? 'your' : 'their'} table${lonely.length > 1 ? 's' : ''}. You can still start.` }
  } else note = { tone: 'good', text: `Ready to start with ${seats.length} players.` }

  return (
    <DraftShell
      hidden={hidden}
      step={1}
      title={shown ? `Draft · ${shown.source.name}` : 'Draft'}
      primary={
        isHost && (
          <button type="button" className="app-header__primary" onClick={() => void handleStart()} disabled={!canStart}>
            {startStatus ? 'Starting…' : solo ? 'Start solo draft' : 'Start draft'}
          </button>
        )
      }
      actions={
        <button type="button" onClick={onLeave}>
          {isHost ? 'End session' : 'Leave room'}
        </button>
      }
    >
      <DraftPane label="Packs" side="left">
        <h2>Packs</h2>
        {!isHost && (
          <>
            <div className="draft-row draft-row--tall">
              <span className="draft-row__name">
                <strong>{shown?.source.name ?? 'Not chosen yet'}</strong>
                {shown && <small>{shown.source.kind === 'cube' ? 'Cube' : 'Set boosters'}</small>}
              </span>
            </div>
            <p className="draft-dim">The host chooses the packs.</p>
          </>
        )}
        {isHost && (
          <>
            <div className="draft-segment draft-segment--wide" role="group" aria-label="Pack source">
              <button type="button" aria-pressed={sourceKind === 'set'} onClick={() => setSourceKind('set')}>
                Set boosters
              </button>
              <button type="button" aria-pressed={sourceKind === 'cube'} onClick={() => setSourceKind('cube')}>
                Cube
              </button>
            </div>
            {sourceKind === 'set' && (
              <>
                {setsError && (
                  <div className="draft-banner draft-banner--bad" role="alert">
                    <p>{setsError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSetsError(null)
                        setSetsTries((n) => n + 1)
                      }}
                    >
                      Try again
                    </button>
                  </div>
                )}
                {!sets && !setsError && <p className="draft-dim">Loading sets…</p>}
                {sets && (
                  <>
                    <input type="search" aria-label="Search sets" placeholder="Search by name, code or year" value={query} onChange={(event) => setQuery(event.target.value)} />
                    <ul className="draft-list draft-sets" aria-label="Sets">
                      {filteredSets.map((set) => (
                        <li key={set.code}>
                          <button type="button" className="draft-option" aria-pressed={set.code === setCode} onClick={() => setSetCode(set.code)}>
                            <span>{set.name}</span>
                            <small>
                              {set.code.toUpperCase()} · {set.releasedAt.slice(0, 4)}
                            </small>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {filteredSets.length === 0 && <p className="draft-dim">No sets match that search.</p>}
                  </>
                )}
              </>
            )}
            {sourceKind === 'cube' && (
              <>
                {cubes.length === 0 && <p className="draft-dim">You have no cubes yet.</p>}
                <ul className="draft-list" aria-label="Cubes">
                  {cubes.map((cube) => (
                    <li key={cube.id}>
                      <button type="button" className="draft-option" aria-pressed={cube.id === cubeId} onClick={() => setCubeId(cube.id)}>
                        <span>{cube.name}</span>
                        <small>{cube.cardCount} cards</small>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="draft-buttons">
                  <button type="button" className="draft-small" onClick={onNewCube}>
                    New cube
                  </button>
                </div>
              </>
            )}
            <Stepper label="Packs per player" value={packsPerPlayer} min={1} max={MAX_PACKS_PER_PLAYER} onChange={setPacksPerPlayer} />
            {sourceKind === 'cube' && <Stepper label="Cards per pack" value={cubePackSize} min={1} max={MAX_CUBE_PACK_SIZE} onChange={setCubePackSize} />}
          </>
        )}
      </DraftPane>

      <DraftPane label="Tables">
        <h2>Tables</h2>
        <p className="draft-dim">Packs pass around the room in seat order. Whoever shares your table is your first opponent.</p>
        {Array.from({ length: DRAFT_TABLE_COUNT }, (_, table) => {
          const pair = [table * 2, table * 2 + 1] as Seat[]
          const taken = pair.filter((seat) => session.roster[seat]).length
          return (
            <section key={table} className="draft-group draft-group--plain" aria-label={`Table ${table + 1}`}>
              <h3 className="draft-table__head">
                <span>Table {table + 1}</span>
                <span className="draft-rule" aria-hidden="true" />
                <span className="draft-pill">{taken === 2 ? 'Full' : taken === 1 ? 'Needs an opponent' : 'Empty'}</span>
              </h3>
              <div className="draft-seats">
                {pair.map((seat) => {
                  const name = session.roster[seat]
                  const self = seat === session.seat
                  return (
                    <div key={seat} className={`draft-seat${self ? ' is-self' : ''}${name ? '' : ' is-open'}`}>
                      <span className="draft-dot" style={{ backgroundColor: SEAT_COLORS[seat] }} aria-hidden="true" />
                      <small>Seat {seat + 1}</small>
                      <strong>{name ? `${name}${self ? ' (you)' : ''}` : 'Open'}</strong>
                      {!name && (
                        <button type="button" className="draft-small" aria-label={`Sit in seat ${seat + 1}`} onClick={() => session.chooseSeat(seat)}>
                          Sit here
                        </button>
                      )}
                      {/* Dev builds only: fill a seat with a bot to test drafting alone. */}
                      {DEV_BOTS && isHost && !name && (
                        <button type="button" className="draft-small" onClick={() => session.addBot(seat)}>
                          Add bot
                        </button>
                      )}
                      {DEV_BOTS && isHost && session.botSeats.includes(seat) && (
                        <button type="button" className="draft-small" onClick={() => session.removeBot(seat)}>
                          Remove
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
        {solo && isHost && (
          <p className="draft-dim draft-measure">
            In a solo draft you make every pick a full table would. After each pick you're passed a fresh pack with one card fewer, as if the other
            drafters had taken theirs.
          </p>
        )}
      </DraftPane>

      <DraftPane label="Room" side="right">
        <h2>Room</h2>
        {session.roomCode && (
          <div className="draft-code">
            <div>
              <span>Room code</span>
              <strong>{session.roomCode}</strong>
            </div>
            <button type="button" onClick={copyCode}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
        <StatusNote tone={note.tone}>{note.text}</StatusNote>
        {shown && (
          <div className="draft-tiles">
            <StatTile label="Cards per pack" value={shown.packSize} />
            <StatTile label="Your picks" value={shown.packSize * shown.packsPerPlayer} />
          </div>
        )}
        {isHost && sourceKind === 'set' && recipe && <p className="draft-dim">{boosterLabelOf(recipe)}s, with the set's own rarity odds.</p>}
        <DraftGroup id="privacy" title="Privacy" count="IP address">
          <PrivacyNotice />
        </DraftGroup>
      </DraftPane>
    </DraftShell>
  )
}

export default DraftRoom
