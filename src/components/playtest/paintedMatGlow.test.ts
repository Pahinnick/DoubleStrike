import { describe, expect, it } from 'vitest'
import { colorSig, colorsThatRose, pointSig, pointsThatLanded } from './paintedMatGlow'

describe('painted playmat glows', () => {
  it('lights only the colors that went up', () => {
    expect(colorsThatRose(colorSig({ G: 1 }), colorSig({ G: 2, U: 1 }))).toEqual(['U', 'G'])
  })

  it('lights nothing when counts drop or only colorless changes', () => {
    expect(colorsThatRose(colorSig({ R: 2 }), colorSig({ R: 0 }))).toEqual([])
    expect(colorsThatRose(colorSig({ C: 0 }), colorSig({ C: 3 }))).toEqual([])
  })

  it('treats missing counts as zero', () => {
    expect(colorSig(undefined)).toBe('0,0,0,0,0')
    expect(colorsThatRose(colorSig(undefined), colorSig({ W: 1 }))).toEqual(['W'])
  })

  it('finds the cards that landed somewhere new, ignoring tapping and order', () => {
    const before = pointSig([{ x: 10, y: 20 }, { x: 300, y: 40 }])
    expect(pointsThatLanded(before, pointSig([{ x: 300.2, y: 40 }, { x: 10, y: 20 }]))).toEqual([])
    expect(pointsThatLanded(before, pointSig([{ x: 10, y: 20 }, { x: 300, y: 40 }, { x: 500, y: 60 }]))).toEqual([{ x: 500, y: 60 }])
    // moved: the new spot ripples, the old one just empties
    expect(pointsThatLanded(before, pointSig([{ x: 10, y: 20 }, { x: 320, y: 90 }]))).toEqual([{ x: 320, y: 90 }])
  })

  it('counts a second card landing on an occupied spot', () => {
    expect(pointsThatLanded(pointSig([{ x: 5, y: 5 }]), pointSig([{ x: 5, y: 5 }, { x: 5, y: 5 }]))).toEqual([{ x: 5, y: 5 }])
    expect(pointsThatLanded('', pointSig([{ x: 1, y: 2 }]))).toEqual([{ x: 1, y: 2 }])
  })
})
