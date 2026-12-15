import { describe, expect, it } from 'vitest'
import { LAYER_DEPTH, MAX_LEAN, parallaxLean } from './parallaxLean'

const SIZE = { width: 1080, height: 720 }
const layers = [LAYER_DEPTH.back, LAYER_DEPTH.far, LAYER_DEPTH.middle, LAYER_DEPTH.front]

describe('parallaxLean', () => {
  it('leans with the pan, so nearer layers move further: mat right of center, layers lean right; mat below, down', () => {
    const lean = parallaxLean({ x: 300, y: 200 }, SIZE, 2, LAYER_DEPTH.front)
    expect(lean.x).toBeGreaterThan(0)
    expect(lean.y).toBeGreaterThan(0)
    const other = parallaxLean({ x: -300, y: -200 }, SIZE, 2, LAYER_DEPTH.front)
    expect(other.x).toBeLessThan(0)
    expect(other.y).toBeLessThan(0)
    expect(parallaxLean({ x: 300, y: 200 }, SIZE, 2, LAYER_DEPTH.back)).toEqual({ x: 0, y: 0 })
  })

  it('keeps the layers in order with an even step between them at every pan distance', () => {
    for (const off of [5, 50, 200, 500, 1000, 3000, 20000]) {
      const xs = layers.map((d) => parallaxLean({ x: off, y: 0 }, SIZE, 2, d).x)
      expect(xs[0]).toBe(0)
      for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1])
      // middle -> far -> back steps are equal: no layer catches up with another at a limit
      expect(xs[2] - xs[1]).toBeCloseTo(xs[1] - xs[0], 6)
      expect(xs[3] - xs[2]).toBeCloseTo(xs[1] - xs[0], 6)
    }
  })

  it('keeps growing as the pan grows, easing toward the bleed without ever passing it', () => {
    let prev = 0
    for (const off of [10, 100, 300, 600, 1200, 5000]) {
      const x = Math.abs(parallaxLean({ x: off, y: 0 }, SIZE, 3, LAYER_DEPTH.front).x)
      expect(x).toBeGreaterThan(prev)
      expect(x).toBeLessThanOrEqual(SIZE.width * MAX_LEAN * 3)
      prev = x
    }
  })

  it('scales with the strength setting and is flat when it is off', () => {
    const one = parallaxLean({ x: 40, y: 0 }, SIZE, 1, LAYER_DEPTH.front).x
    const two = parallaxLean({ x: 40, y: 0 }, SIZE, 2, LAYER_DEPTH.front).x
    expect(two / one).toBeGreaterThan(1.9)
    expect(parallaxLean({ x: 400, y: 300 }, SIZE, 0, LAYER_DEPTH.front)).toEqual({ x: 0, y: 0 })
  })
})
