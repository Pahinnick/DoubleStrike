/**
 * Seat geometry for the shared multiplayer table.
 *
 * Every seat's battlefield sits on one virtual table, in a grid of quadrants each the size of the
 * solo battlefield (`CANVAS_W × CANVAS_H`): 2×2 for up to four players, 3×2 once there are five or
 * six. Card positions stay seat-relative (0..CANVAS_W × 0..CANVAS_H) on the wire and in game state;
 * the renderer just offsets a seat's cards by its quadrant origin, so the table can change shape
 * without any card moving on its mat.
 *
 * Pure — no React — so it's unit-testable like `src/engine/*`.
 */
import { HOST_SEAT, REGULAR_TABLE_PLAYERS, type Seat } from '../../net/protocol'

/** A Magic color per seat, reusing the app's mana-color theme variables. */
export const SEAT_COLORS: Record<Seat, string> = {
  0: 'var(--color-r)', // Red
  1: 'var(--color-u)', // Blue
  2: 'var(--color-w)', // White
  3: 'var(--color-g)', // Green
  // Black, pulled toward the text color: on its own it disappears against the dark table.
  4: 'color-mix(in srgb, var(--color-b) 55%, var(--text))',
  5: 'var(--accent)', // Purple
}

export const SEAT_COLOR_NAMES: Record<Seat, string> = {
  0: 'Red',
  1: 'Blue',
  2: 'White',
  3: 'Green',
  4: 'Black',
  5: 'Purple',
}

/** A quadrant's place in the grid, 0-based from the table's top-left. */
type Cell = { col: number; row: number }

/** Which seats are at the table and where each one's quadrant is. */
export type TableLayout = { seats: readonly Seat[]; cells: Partial<Record<Seat, Cell>>; cols: number; rows: number }

/** Clockwise turn order around the actual table edges: bottom-left → along the top → back along
 *  the bottom. Raw seat-number order (0,1,2,3) would jump diagonally across the table between
 *  seats 1 and 2 instead of passing to the adjacent seat. */
export const TURN_ORDER: readonly Seat[] = [0, 2, 3, 4, 5, 1]

/** The four quadrants of the regular table, clockwise from the host's. */
const REGULAR_CELLS: readonly Cell[] = [
  { col: 0, row: 1 }, // bottom-left
  { col: 0, row: 0 }, // top-left
  { col: 1, row: 0 }, // top-right
  { col: 1, row: 1 }, // bottom-right
]

function layout(seats: readonly Seat[], cellOf: (index: number) => Cell): TableLayout {
  const cells = Object.fromEntries(seats.map((seat, i) => [seat, cellOf(i)])) as TableLayout['cells']
  const all = Object.values(cells)
  return { seats, cells, cols: Math.max(...all.map((c) => c.col)) + 1, rows: Math.max(...all.map((c) => c.row)) + 1 }
}

/** The regular table: seat 0 (the host) bottom-left, then 2, 3 and 1 clockwise. */
const FOUR_SEATS = layout([0, 2, 3, 1], (i) => REGULAR_CELLS[i])

/** Six seats: the regular table with seats 4 and 5 in a third column on the right, so nobody
 *  already sitting down moves when the fifth player arrives. */
const SIX_SEATS = layout([0, 2, 3, 4, 5, 1], (i) => [...REGULAR_CELLS.slice(0, 3), { col: 2, row: 0 }, { col: 2, row: 1 }, REGULAR_CELLS[3]][i])

/** A 1v1 table (a draft match): just the left column — seat 0 at the bottom, seat 2 across from
 *  it at the top. These are the first two seats a room hands out (see protocol's SEAT_JOIN_ORDER),
 *  so a two-player room needs no re-seating, and each player still sees their own board at the
 *  bottom (seat 2's view flips, as on the full table). */
export const DUEL_SEATS: readonly Seat[] = [0, 2]
export const DUEL_TABLE = layout(DUEL_SEATS, (i) => REGULAR_CELLS[i])

/** The table for the players currently seated: the regular four seats, or six when `big`.
 *
 *  A pod that was bigger and shrank back can still have someone in seat 4 or 5. They keep their
 *  seat (commander damage and card ownership go by it) and are just drawn in the regular table's
 *  free quadrant; everyone is laid out clockwise so turns still pass around the table. */
export function podTable(occupied: readonly Seat[], big: boolean): TableLayout {
  if (big) return SIX_SEATS
  if (occupied.every((seat) => FOUR_SEATS.cells[seat])) return FOUR_SEATS
  const seated = TURN_ORDER.filter((seat) => occupied.includes(seat))
  const empty = TURN_ORDER.filter((seat) => !occupied.includes(seat))
  return layout([...seated, ...empty].slice(0, REGULAR_TABLE_PLAYERS), (i) => REGULAR_CELLS[i])
}

/** Top-left corner of a seat's quadrant in table (surface) space, in canvas pixels. */
export function seatOrigin(table: TableLayout, seat: Seat, canvasW: number, canvasH: number): { x: number; y: number } {
  const { col, row } = table.cells[seat] ?? REGULAR_CELLS[0]
  return { x: col * canvasW, y: row * canvasH }
}

/** Whose quadrant a table-space point falls in (the nearest one, for a point off the edge). */
export function seatAtPoint(table: TableLayout, x: number, y: number, canvasW: number, canvasH: number): Seat | null {
  const clamp = (n: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(n)))
  const col = clamp(x / canvasW, table.cols)
  const row = clamp(y / canvasH, table.rows)
  return table.seats.find((seat) => table.cells[seat]?.col === col && table.cells[seat]?.row === row) ?? null
}

/** Table dimensions: just big enough for its quadrants. */
export function tableSize(table: TableLayout, canvasW: number, canvasH: number): { width: number; height: number } {
  return { width: canvasW * table.cols, height: canvasH * table.rows }
}

/** Next seat clockwise among those currently occupied, for Pass Turn. Starts the ring at
 *  the first occupied seat (table order) if there's no current active seat, or it's since
 *  left the pod. Callers gate who may invoke this to the active seat's own player. */
export function nextActiveSeat(current: Seat | null, occupiedSeats: readonly Seat[]): Seat {
  const ring = TURN_ORDER.filter((seat) => occupiedSeats.includes(seat))
  if (ring.length === 0) return current ?? HOST_SEAT
  if (current === null) return ring[0]
  const idx = ring.indexOf(current)
  return idx === -1 ? ring[0] : ring[(idx + 1) % ring.length]
}

/**
 * True when passing the turn on from `current` wraps the ring back to its first seat — i.e. the
 * table has just completed a full round and the shared turn counter should tick over.
 *
 * Deliberately false for the two cases nextActiveSeat also treats as "start at the beginning"
 * rather than "continue": no current seat at all (the very first Pass Turn kicking the game off,
 * which begins round 1 rather than ending one) and a `current` that's no longer occupied (a seat
 * vacated mid-game — the rotation recovers by restarting at the ring's head, which isn't a round
 * anyone actually played through).
 *
 * `firstSeat` is who took the game's first turn. A round ends when the turn comes back round to
 * that seat — or passes over it, if that player has since been eliminated or left. Without it
 * (an older peer that doesn't send one) the round is measured from the head of the seat order,
 * which is only right when that seat happened to go first.
 */
export function completesRound(current: Seat | null, occupiedSeats: readonly Seat[], firstSeat?: Seat | null): boolean {
  if (current === null) return false
  const ring = TURN_ORDER.filter((seat) => occupiedSeats.includes(seat))
  if (ring.length === 0) return false
  const idx = ring.indexOf(current)
  if (idx === -1) return false
  if (firstSeat === undefined || firstSeat === null) return (idx + 1) % ring.length === 0

  // Walk the full table order from the seat after `current` up to and including the seat the
  // turn lands on, looking for the first player's seat along the way.
  const next = ring[(idx + 1) % ring.length]
  let at = TURN_ORDER.indexOf(current)
  for (let step = 0; step < TURN_ORDER.length; step++) {
    at = (at + 1) % TURN_ORDER.length
    if (TURN_ORDER[at] === firstSeat) return true
    if (TURN_ORDER[at] === next) return false
  }
  return false
}

/** Uniformly random seat among those occupied, for "who goes first". */
export function pickRandomSeat(occupiedSeats: readonly Seat[]): Seat {
  return occupiedSeats[Math.floor(Math.random() * occupiedSeats.length)]
}

/**
 * The sequence of seats to flash through for a "spin the wheel" animation, ending exactly
 * on `finalSeat` — caller drives the actual timing (see PlaytestView's handleRandomizeStart).
 * Walks the table-order ring for `extraLoops` full laps plus however many extra steps are
 * needed to land on `finalSeat`, so the spin always completes at least `extraLoops` laps
 * regardless of how close `finalSeat` happens to be.
 */
export function buildSpinSequence(occupiedSeats: readonly Seat[], finalSeat: Seat, extraLoops = 3): Seat[] {
  const ring = TURN_ORDER.filter((seat) => occupiedSeats.includes(seat))
  if (ring.length === 0) return [finalSeat]
  const finalIdx = ring.indexOf(finalSeat)
  const stepsToFinal = finalIdx === -1 ? 0 : finalIdx
  const totalSteps = ring.length * extraLoops + stepsToFinal
  const sequence: Seat[] = []
  for (let i = 0; i <= totalSteps; i++) {
    sequence.push(ring[i % ring.length])
  }
  return sequence
}
