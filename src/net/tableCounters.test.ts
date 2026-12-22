import { describe, expect, it } from 'vitest'
import { applyTableCounterOp, MAX_TABLE_COUNTERS, type TableCounter } from './tableCounters'

const storm: TableCounter = { id: 'a', label: 'Storm', color: 'blue', value: 2, x: 0, y: 0, eachTurn: true }
const energy: TableCounter = { id: 'b', label: 'Energy', color: 'gold', value: 5, x: 9, y: 9 }

describe('applyTableCounterOp', () => {
  it('counts every change, whoever sent it first', () => {
    const next = applyTableCounterOp(applyTableCounterOp([storm], { kind: 'adjust', id: 'a', delta: 1 }), { kind: 'adjust', id: 'a', delta: 1 })
    expect(next[0].value).toBe(4)
  })

  it('clears only the per-turn ones when the turn passes, and all of them for a new game', () => {
    expect(applyTableCounterOp([storm, energy], { kind: 'newTurn' }).map((c) => c.value)).toEqual([0, 5])
    expect(applyTableCounterOp([storm, energy], { kind: 'zero' }).map((c) => c.value)).toEqual([0, 0])
  })

  it('edits only what it was given', () => {
    expect(applyTableCounterOp([energy], { kind: 'edit', id: 'b', x: 50 })).toEqual([{ ...energy, x: 50 }])
  })

  it('hands back the same list when nothing changes', () => {
    const list = [energy]
    expect(applyTableCounterOp(list, { kind: 'newTurn' })).toBe(list)
    expect(applyTableCounterOp(list, { kind: 'remove', id: 'gone' })).toBe(list)
    expect(applyTableCounterOp(list, { kind: 'add', counter: energy })).toBe(list)
  })

  it('stops at the most a table holds', () => {
    const full = Array.from({ length: MAX_TABLE_COUNTERS }, (_, i) => ({ ...energy, id: `${i}` }))
    expect(applyTableCounterOp(full, { kind: 'add', counter: storm })).toBe(full)
  })
})
