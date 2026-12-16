import { describe, expect, it } from 'vitest'
import recipes from './data/boosterRecipes.json'
import creatures from './data/packCreatures.json'
import { mixWrappers, wrapperArtForCube, wrapperArtForSet } from './packArt'

const creature = (id: string, rarity = 'common', type_line = 'Creature — Bear') => ({ id, name: id, rarity, type_line })

describe('wrapper creatures', () => {
  it('puts legendary and rarer creatures first for a set without a list', () => {
    const cards = [creature('bear'), creature('dragon', 'rare'), creature('hero', 'uncommon', 'Legendary Creature — Human'), { id: 'bolt', name: 'bolt', type_line: 'Instant' }]
    expect(wrapperArtForSet('zzz', cards)).toEqual(['hero', 'dragon', 'bear'])
  })

  it("uses a cube's own creatures, or any card if it has none", () => {
    const bolt = { id: 'bolt', name: 'bolt', type_line: 'Instant' }
    expect(wrapperArtForCube([bolt, creature('bear')])).toEqual(['bear'])
    expect(wrapperArtForCube([bolt])).toEqual(['bolt'])
  })

  it('gives every pack a different one while there are enough', () => {
    expect(new Set(mixWrappers(['a', 'b', 'c', 'd'], 3, null)).size).toBe(3)
    expect(mixWrappers(['a'], 3, 'a')).toEqual(['a', 'a', 'a'])
    expect(mixWrappers([], 3, null)).toEqual([])
  })

  it('never starts with the one that led last time', () => {
    for (let i = 0; i < 40; i++) expect(mixWrappers(['a', 'b', 'c'], 3, 'a')[0]).not.toBe('a')
  })

  it('has hand-picked names only for sets that can be drafted, without repeats', () => {
    for (const [code, names] of Object.entries(creatures as Record<string, string[]>)) {
      expect(recipes).toHaveProperty(code)
      expect(new Set(names).size).toBe(names.length)
    }
  })
})
