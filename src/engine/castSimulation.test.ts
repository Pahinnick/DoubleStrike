import { describe, expect, it } from 'vitest'
import { parseManaCost, pipShapeKey } from './manaCost'
import { simulateCastability, type RampPiece } from './castSimulation'
import { landsFromOverride, type LandSource } from './manaSources'

const forests = [{ quantity: 38, colors: ['G' as const] }]

function turnFor(cost: string, lands: LandSource[] = forests, ramp: RampPiece[] = [], games = 3000) {
  const req = parseManaCost(cost)
  return simulateCastability([req], lands, ramp, 99, { games }).get(pipShapeKey(req))!
}

describe('simulateCastability', () => {
  it('never casts a cost before its turn without ramp — one land per turn', () => {
    const two = turnFor('{1}{G}')
    expect(two.probByTurn[0]).toBe(0)
    expect(two.expectedTurn!).toBeGreaterThanOrEqual(2)
    const four = turnFor('{3}{G}')
    expect(four.probByTurn.slice(0, 3).every((p) => p === 0)).toBe(true)
    expect(four.expectedTurn!).toBeGreaterThan(4)
  })

  it('lets ramp cast on turn 1 come online on turn 2, not before', () => {
    const dorks: RampPiece[] = [{ quantity: 10, cost: parseManaCost('{G}'), colors: ['G'] }]
    const withRamp = turnFor('{2}{G}', forests, dorks)
    const without = turnFor('{2}{G}')
    expect(without.probByTurn[1]).toBe(0)
    expect(withRamp.probByTurn[1]).toBeGreaterThan(0)
    expect(withRamp.expectedTurn!).toBeLessThan(without.expectedTurn!)
  })

  it('needs a source of the right color, not just enough lands', () => {
    const mountains = [{ quantity: 38, colors: ['R' as const] }]
    expect(turnFor('{G}', mountains).expectedTurn).toBeNull()
  })

  it('pays two colors from duals but not from one land twice', () => {
    const oneDual = [{ quantity: 1, colors: ['W' as const, 'U' as const] }]
    expect(turnFor('{W}{U}', oneDual, [], 200).probByTurn[9]).toBe(0)
  })

  it('gives the same numbers on every run', () => {
    expect(turnFor('{2}{G}{G}')).toEqual(turnFor('{2}{G}{G}'))
  })
})

describe('landsFromOverride', () => {
  it('stacks overlapping color counts into duals, the rest colorless', () => {
    const lands = landsFromOverride(4, { W: 3, U: 2 })
    expect(lands.map((l) => l.colors)).toEqual([['W', 'U'], ['W', 'U'], ['W'], []])
  })
})
