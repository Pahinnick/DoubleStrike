import { describe, expect, it } from 'vitest'
import { matchTables, openSeatAt } from './matchTables'

const ROOM = 'ABC234'

describe('tables after a draft', () => {
  it('seats two players, with who is watching and who is next', () => {
    const [table, ...rest] = matchTables(
      {
        0: { state: 'playing', opponentSeat: 1, room: ROOM },
        1: { state: 'playing', opponentSeat: 0, room: ROOM },
        2: { state: 'building', opponentSeat: null, watching: ROOM, next: ROOM },
        3: { state: 'building', opponentSeat: null },
      },
      [],
    )
    expect(rest).toEqual([])
    expect(table).toMatchObject({ room: ROOM, players: [0, 1], full: true, watchers: [2], queue: [2] })
  })

  it('says who a lone player came to meet', () => {
    const [table] = matchTables({ 4: { state: 'waiting', opponentSeat: 5, room: ROOM } }, [])
    expect(table).toMatchObject({ players: [4], full: false, waitingFor: 5 })
  })

  it('leaves out anyone who has disconnected', () => {
    expect(matchTables({ 4: { state: 'waiting', opponentSeat: null, room: ROOM } }, [4])).toEqual([])
  })

  it('seats the two playing, not someone who came in after them', () => {
    const [table] = matchTables(
      {
        0: { state: 'waiting', opponentSeat: 1, room: ROOM },
        1: { state: 'playing', opponentSeat: 2, room: ROOM },
        2: { state: 'playing', opponentSeat: 1, room: ROOM },
      },
      [],
    )
    expect(table.players).toEqual([1, 2])
  })

  it('only calls a seat open once the player left there has noticed', () => {
    const stillPlaying = { 0: { state: 'playing' as const, opponentSeat: 1 as const, room: ROOM } }
    expect(openSeatAt(matchTables(stillPlaying, [])[0], stillPlaying)).toBeNull()
    const waiting = { 0: { state: 'waiting' as const, opponentSeat: null, room: ROOM } }
    expect(openSeatAt(matchTables(waiting, [])[0], waiting)).toBe(0)
    expect(openSeatAt(undefined, {})).toBeNull()
  })
})
