import { describe, expect, it } from 'vitest'
import { SEAT_JOIN_ORDER, type Seat } from '../../net/protocol'
import { buildSpinSequence, DUEL_SEATS, DUEL_TABLE, completesRound, nextActiveSeat, pickRandomSeat, podTable, seatAtPoint, seatOrigin, tableSize, TURN_ORDER } from './podLayout'

const W = 2400
const H = 1600

const regular = podTable([0], false)
const six = podTable([0, 1, 2, 3, 4], true)

describe('podLayout', () => {
  it('is the regular 2×2 table for one to four players', () => {
    for (const players of [1, 2, 3, 4]) {
      const table = podTable(SEAT_JOIN_ORDER.slice(0, players), false)
      expect([...table.seats].sort()).toEqual([0, 1, 2, 3])
      expect(tableSize(table, W, H)).toEqual({ width: 2 * W, height: 2 * H })
    }
  })

  it('seats the host (0) bottom-left and fills across/up', () => {
    expect(seatOrigin(regular, 0, W, H)).toEqual({ x: 0, y: H }) // bottom-left
    expect(seatOrigin(regular, 1, W, H)).toEqual({ x: W, y: H }) // bottom-right
    expect(seatOrigin(regular, 2, W, H)).toEqual({ x: 0, y: 0 }) // top-left
    expect(seatOrigin(regular, 3, W, H)).toEqual({ x: W, y: 0 }) // top-right
  })

  it('grows a third column for five or six, without moving the first four', () => {
    expect(tableSize(six, W, H)).toEqual({ width: 3 * W, height: 2 * H })
    for (const seat of [0, 1, 2, 3] as const) expect(seatOrigin(six, seat, W, H)).toEqual(seatOrigin(regular, seat, W, H))
    expect(seatOrigin(six, 4, W, H)).toEqual({ x: 2 * W, y: 0 })
    expect(seatOrigin(six, 5, W, H)).toEqual({ x: 2 * W, y: H })
  })

  it('a 1v1 (draft match) table is just two boards, the first two seats a room hands out, facing each other', () => {
    expect(tableSize(DUEL_TABLE, W, H)).toEqual({ width: W, height: 2 * H })
    expect(seatOrigin(DUEL_TABLE, DUEL_SEATS[0], W, H)).toEqual({ x: 0, y: H }) // bottom
    expect(seatOrigin(DUEL_TABLE, DUEL_SEATS[1], W, H)).toEqual({ x: 0, y: 0 }) // top, across from it
    expect(SEAT_JOIN_ORDER.slice(0, 2)).toEqual([...DUEL_SEATS])
  })

  it('a pod back down to four uses the regular table, whichever seats are left', () => {
    // Every way to have 2-4 players with the host still there.
    const others = [1, 2, 3, 4, 5] as Seat[]
    for (let mask = 1; mask < 32; mask++) {
      const occupied: Seat[] = [0, ...others.filter((_, i) => mask & (1 << i))]
      if (occupied.length > 4) continue
      const table = podTable(occupied, false)
      expect(tableSize(table, W, H)).toEqual({ width: 2 * W, height: 2 * H })
      expect(table.seats).toHaveLength(4)
      for (const seat of occupied) expect(table.seats).toContain(seat)
      expect(new Set(table.seats.map((s) => JSON.stringify(seatOrigin(table, s, W, H)))).size).toBe(4)
      expect(seatOrigin(table, 0, W, H)).toEqual({ x: 0, y: H })
      // Turns still pass clockwise: bottom-left, top-left, top-right, bottom-right.
      const clockwise = [`0,${H}`, '0,0', `${W},0`, `${W},${H}`]
      const visited = TURN_ORDER.filter((s) => occupied.includes(s)).map((s) => {
        const o = seatOrigin(table, s, W, H)
        return clockwise.indexOf(`${o.x},${o.y}`)
      })
      expect(visited).toEqual([...visited].sort())
    }
  })

  it('finds whose quadrant a point is in, at either size and off the edge', () => {
    for (const table of [regular, six, DUEL_TABLE]) {
      for (const seat of table.seats) {
        const o = seatOrigin(table, seat, W, H)
        expect(seatAtPoint(table, o.x + W / 2, o.y + H / 2, W, H)).toBe(seat)
      }
    }
    expect(seatAtPoint(six, 9 * W, -50, W, H)).toBe(4)
    expect(seatAtPoint(regular, 9 * W, -50, W, H)).toBe(3)
  })
})

describe('a five or six player table', () => {
  it('passes the turn all the way round the edge, then ticks the round', () => {
    const all = [0, 1, 2, 3, 4, 5] as const
    const order: Seat[] = [0]
    while (order.length < 6) order.push(nextActiveSeat(order[order.length - 1], all))
    expect(order).toEqual([0, 2, 3, 4, 5, 1])
    expect(nextActiveSeat(1, all)).toBe(0)
    expect(all.filter((s) => completesRound(s, all, 0))).toEqual([1])
  })

  it('skips the sixth seat when five are playing', () => {
    expect(nextActiveSeat(4, [0, 1, 2, 3, 4])).toBe(1)
  })
})

describe('nextActiveSeat', () => {
  it('starts the ring at the first occupied seat in turn order when there is no current seat', () => {
    expect(nextActiveSeat(null, [0, 1, 2, 3])).toBe(0)
    expect(nextActiveSeat(null, [2, 1])).toBe(2) // turn order is 0,2,3,1 — 2 comes before 1
  })

  it('advances clockwise around the table edges, not diagonally by raw seat number', () => {
    expect(nextActiveSeat(0, [0, 1, 2, 3])).toBe(2) // bottom-left -> top-left
    expect(nextActiveSeat(2, [0, 1, 2, 3])).toBe(3) // top-left -> top-right
    expect(nextActiveSeat(3, [0, 1, 2, 3])).toBe(1) // top-right -> bottom-right
    expect(nextActiveSeat(1, [0, 1, 2, 3])).toBe(0) // wraps: bottom-right -> bottom-left
  })

  it('skips unoccupied seats', () => {
    expect(nextActiveSeat(0, [0, 3])).toBe(3)
    expect(nextActiveSeat(3, [0, 3])).toBe(0)
  })

  it('restarts the ring if the current active seat has since left', () => {
    expect(nextActiveSeat(2, [0, 1])).toBe(0)
  })
})

describe('completesRound', () => {
  it('is true only on the pass that wraps back to the ring start', () => {
    // Turn order 0,2,3,1 — only the last seat's pass closes the round.
    expect(completesRound(0, [0, 1, 2, 3])).toBe(false)
    expect(completesRound(2, [0, 1, 2, 3])).toBe(false)
    expect(completesRound(3, [0, 1, 2, 3])).toBe(false)
    expect(completesRound(1, [0, 1, 2, 3])).toBe(true)
  })

  it('tracks the occupied ring, not raw seat numbers', () => {
    // With only 0 and 3 seated, 3 is the last seat in the ring even though 1 outranks it.
    expect(completesRound(0, [0, 3])).toBe(false)
    expect(completesRound(3, [0, 3])).toBe(true)
  })

  it('is true every pass in a one-player ring', () => {
    expect(completesRound(0, [0])).toBe(true)
  })

  it('is false for the opening pass and for a seat that has left', () => {
    expect(completesRound(null, [0, 1, 2, 3])).toBe(false)
    // nextActiveSeat restarts the ring here rather than continuing it, so no round was completed.
    expect(completesRound(2, [0, 1])).toBe(false)
  })

  it('agrees with nextActiveSeat about where the ring wraps', () => {
    const occupied = [0, 1, 2, 3] as const
    for (const seat of occupied) {
      const wrapped = nextActiveSeat(seat, occupied) === 0
      expect(completesRound(seat, occupied)).toBe(wrapped)
    }
  })
})

describe('pickRandomSeat', () => {
  it('only ever picks an occupied seat', () => {
    for (let i = 0; i < 50; i++) {
      expect([0, 2]).toContain(pickRandomSeat([0, 2]))
    }
  })

  it('is capable of picking every occupied seat given enough trials', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 200; i++) seen.add(pickRandomSeat([0, 1, 2, 3]))
    expect(seen).toEqual(new Set([0, 1, 2, 3]))
  })
})

describe('buildSpinSequence', () => {
  it('ends exactly on the requested final seat', () => {
    for (const finalSeat of [0, 1, 2, 3] as const) {
      const seq = buildSpinSequence([0, 1, 2, 3], finalSeat)
      expect(seq[seq.length - 1]).toBe(finalSeat)
    }
  })

  it('runs at least the requested number of full laps around the table', () => {
    const seq = buildSpinSequence([0, 1, 2, 3], 0, 3)
    // 4 occupied seats * 3 laps + 1 (inclusive of the start) = 13 steps minimum
    expect(seq.length).toBeGreaterThanOrEqual(13)
  })

  it('only ever visits occupied seats', () => {
    const seq = buildSpinSequence([0, 3], 3)
    expect(seq.every((s) => s === 0 || s === 3)).toBe(true)
  })

  it('falls back to just the final seat when nobody is occupied (defensive)', () => {
    expect(buildSpinSequence([], 1)).toEqual([1])
  })
})

describe('completesRound — measured from whoever went first', () => {
  // Table order is 0 -> 2 -> 3 -> 1.
  const all = [0, 1, 2, 3] as const

  it('does not tick after one turn when someone other than seat 0 went first', () => {
    // Seat 1 went first and passes to seat 0: nobody else has had a turn yet.
    expect(completesRound(1, all, 1)).toBe(false)
    // The old head-of-the-ring measure got this wrong.
    expect(completesRound(1, all)).toBe(true)
  })

  it('ticks when the turn comes back round to the first player', () => {
    expect(completesRound(0, all, 1)).toBe(false)
    expect(completesRound(2, all, 1)).toBe(false)
    expect(completesRound(3, all, 1)).toBe(true)
  })

  it('ticks when the turn passes over a first player who is out', () => {
    // Seat 1 went first but is no longer in the rotation: 3 passes straight on to 0.
    expect(completesRound(3, [0, 2, 3], 1)).toBe(true)
    expect(completesRound(0, [0, 2, 3], 1)).toBe(false)
  })
})
