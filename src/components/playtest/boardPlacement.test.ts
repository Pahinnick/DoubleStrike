import { describe, expect, it } from 'vitest'
import { attachesWhenDropped, cardUnder, detachedSpot, landSpot, snapToNeighbours, SNAP_GAP } from './boardPlacement'

const card = { w: 90, h: 126 }
const canvas = { w: 1080, h: 720 }

describe('snapToNeighbours', () => {
  const other = { x: 400, y: 300 }
  it('lines a card up beside, above or below one it nearly touches', () => {
    expect(snapToNeighbours({ x: 505, y: 312 }, [other], card, canvas)).toEqual({ x: 400 + 90 + SNAP_GAP, y: 300 })
    expect(snapToNeighbours({ x: 295, y: 290 }, [other], card, canvas)).toEqual({ x: 400 - 90 - SNAP_GAP, y: 300 })
    expect(snapToNeighbours({ x: 410, y: 440 }, [other], card, canvas)).toEqual({ x: 400, y: 300 + 126 + SNAP_GAP })
    expect(snapToNeighbours({ x: 392, y: 160 }, [other], card, canvas)).toEqual({ x: 400, y: 300 - 126 - SNAP_GAP })
  })

  it('leaves a card alone when it is well clear, or laid on top on purpose', () => {
    expect(snapToNeighbours({ x: 540, y: 300 }, [other], card, canvas)).toEqual({ x: 540, y: 300 })
    expect(snapToNeighbours({ x: 430, y: 320 }, [other], card, canvas)).toEqual({ x: 430, y: 320 })
  })

  it('never snaps onto another card or off the mat', () => {
    const next = { x: 498, y: 300 }
    expect(snapToNeighbours({ x: 500, y: 305 }, [other, next], card, canvas)).toEqual({ x: 500, y: 305 })
    expect(snapToNeighbours({ x: 0, y: 300 }, [{ x: 90, y: 300 }], card, canvas)).toEqual({ x: 0, y: 300 })
  })
})

describe('landSpot', () => {
  it('fills a row along the bottom from the left, then starts one above', () => {
    const lands: { x: number; y: number }[] = []
    for (let i = 0; i < 12; i++) lands.push(landSpot(lands, card, canvas)!)
    expect(lands[0]).toEqual({ x: 12, y: 582 })
    expect(lands[1]).toEqual({ x: 110, y: 582 })
    const second = lands.findIndex((l) => l.y !== 582)
    expect(second).toBe(10)
    expect(lands[second]).toEqual({ x: 12, y: 582 - 126 - SNAP_GAP })
  })

  it('fills the gap a land left behind', () => {
    expect(landSpot([{ x: 12, y: 582 }, { x: 208, y: 582 }], card, canvas)).toEqual({ x: 110, y: 582 })
  })

  it('is the bottom left as seen by a player whose view is turned round', () => {
    expect(landSpot([], card, canvas, true)).toEqual({ x: 1080 - 90 - 12, y: 12 })
  })
})

describe('attaching', () => {
  it('finds the topmost card under the cursor', () => {
    const cards = [{ id: 'under', x: 0, y: 0 }, { id: 'over', x: 40, y: 40 }]
    expect(cardUnder({ x: 60, y: 60 }, cards, card)?.id).toBe('over')
    expect(cardUnder({ x: 500, y: 60 }, cards, card)).toBeUndefined()
  })

  it.each([
    ['Artifact — Equipment', true],
    ['Enchantment — Aura', true],
    ['Artifact', true],
    ['Legendary Enchantment', true],
    ['Artifact Creature — Equipment Golem', true],
    ['Artifact Creature — Golem', false],
    ['Enchantment Creature — God', false],
    ['Artifact — Vehicle', false],
    ['Artifact Land', false],
    ['Creature — Bear', false],
    ['', false],
  ])('%s attaches: %s', (typeLine, expected) => {
    expect(attachesWhenDropped(typeLine)).toBe(expected)
  })

  it('puts an unattached card down beside its old host, past anything already there', () => {
    expect(detachedSpot({ x: 400, y: 300 }, [], card, canvas)).toEqual({ x: 498, y: 300 })
    expect(detachedSpot({ x: 400, y: 300 }, [{ x: 498, y: 300 }], card, canvas)).toEqual({ x: 302, y: 300 })
  })
})
