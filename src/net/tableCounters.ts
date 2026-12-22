/**
 * Counters that sit on the table itself — storm count, cards drawn, creatures that died — rather
 * than on a card. They belong to the table, not to a player: anyone can place, move or change one.
 *
 * In a pod the host holds the one true list. Everyone sends it small changes ("+1 on this one") and
 * it sends the whole list back, so two players clicking at the same moment both count and nobody's
 * copy can drift. Pure: `peerConnection` and PlaytestView both apply changes through this.
 */
import type { CounterColor } from './protocol'

export type TableCounter = {
  id: string
  label: string
  color: CounterColor
  value: number
  /** Table-absolute position of its top-left corner, like a ping (see PingMessage). */
  x: number
  y: number
  /** Goes back to 0 whenever the turn passes (storm count, cards drawn this turn). */
  eachTurn?: boolean
}

export type TableCounterOp =
  | { kind: 'add'; counter: TableCounter }
  | { kind: 'adjust'; id: string; delta: number }
  | { kind: 'edit'; id: string; label?: string; color?: CounterColor; value?: number; x?: number; y?: number; eachTurn?: boolean }
  | { kind: 'remove'; id: string }
  /** The turn passed: every `eachTurn` counter goes back to 0. */
  | { kind: 'newTurn' }
  /** A new game on the same table: every counter back to 0, all left where they are. */
  | { kind: 'zero' }

export const MAX_TABLE_COUNTERS = 40
export const MAX_COUNTER_LABEL = 24

/** Returns the same array when the change does nothing, so callers can skip re-sending it. */
export function applyTableCounterOp(counters: TableCounter[], op: TableCounterOp): TableCounter[] {
  switch (op.kind) {
    case 'add':
      if (counters.length >= MAX_TABLE_COUNTERS || counters.some((c) => c.id === op.counter.id)) return counters
      return [...counters, op.counter]
    case 'adjust':
      if (op.delta === 0 || !counters.some((c) => c.id === op.id)) return counters
      return counters.map((c) => (c.id === op.id ? { ...c, value: c.value + op.delta } : c))
    case 'edit': {
      if (!counters.some((c) => c.id === op.id)) return counters
      const patch: Partial<TableCounter> = {}
      if (op.label !== undefined) patch.label = op.label
      if (op.color !== undefined) patch.color = op.color
      if (op.value !== undefined) patch.value = op.value
      if (op.x !== undefined) patch.x = op.x
      if (op.y !== undefined) patch.y = op.y
      if (op.eachTurn !== undefined) patch.eachTurn = op.eachTurn
      return counters.map((c) => (c.id === op.id ? { ...c, ...patch } : c))
    }
    case 'remove':
      return counters.some((c) => c.id === op.id) ? counters.filter((c) => c.id !== op.id) : counters
    case 'newTurn':
      return counters.some((c) => c.eachTurn && c.value !== 0) ? counters.map((c) => (c.eachTurn ? { ...c, value: 0 } : c)) : counters
    case 'zero':
      return counters.some((c) => c.value !== 0) ? counters.map((c) => ({ ...c, value: 0 })) : counters
  }
}
