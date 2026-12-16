/**
 * The tables after a draft, worked out from what each drafter last said they were doing. A table is
 * one match room: one or two players sitting at it, and whoever is watching or waiting for a seat.
 */
import type { DraftMatchStatus } from '../net/draftProtocol'
import type { Seat } from '../net/protocol'

export type MatchTable = {
  /** The match room, or null for someone at the table on their own without one. */
  room: string | null
  /** Draft seats of the one or two players sitting here. */
  players: Seat[]
  /** Both seats are taken. */
  full: boolean
  /** Who the lone player is waiting for, if they came to meet someone in particular. */
  waitingFor: Seat | null
  watchers: Seat[]
  /** Players who asked for the next open seat. */
  queue: Seat[]
}

export function matchTables(statuses: Partial<Record<Seat, DraftMatchStatus>>, away: readonly Seat[]): MatchTable[] {
  const here = (Object.entries(statuses) as [string, DraftMatchStatus][])
    .map(([seat, status]) => ({ seat: Number(seat) as Seat, status }))
    .filter(({ seat }) => !away.includes(seat))
    .sort((a, b) => a.seat - b.seat)

  const groups = new Map<string, typeof here>()
  for (const entry of here) {
    if (entry.status.state === 'building') continue
    const key = entry.status.room ?? `alone-${entry.seat}`
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }

  return [...groups.values()].map((group) => {
    // Someone who arrived just as the last seat went waits in the room: the two playing come first.
    const seated = [...group].sort((a, b) => Number(b.status.state === 'playing') - Number(a.status.state === 'playing')).slice(0, 2)
    const room = group[0].status.room ?? null
    const full = seated.length === 2
    return {
      room,
      players: seated.map(({ seat }) => seat).sort((a, b) => a - b),
      full,
      waitingFor: full ? null : seated[0].status.opponentSeat,
      watchers: room === null ? [] : here.filter(({ status }) => status.watching === room).map(({ seat }) => seat),
      queue: room === null ? [] : here.filter(({ status }) => status.next === room).map(({ seat }) => seat),
    }
  })
}

/** A seat has genuinely opened at a table: one player left there, who has noticed they're alone.
 *  (For a moment after someone leaves, the other still reports playing them.) */
export function openSeatAt(table: MatchTable | undefined, statuses: Partial<Record<Seat, DraftMatchStatus>>): Seat | null {
  if (!table || table.full) return null
  const [player] = table.players
  return statuses[player]?.state === 'waiting' ? player : null
}
