import { describe, expect, it } from 'vitest'
import type { DeckCard } from '../../state/types'
import type { CardSnapshot } from '../../storage/cardCache'
import { buildWallpaperArts, shuffled } from './wallpaperArts'

function snapshot(id: string, overrides: Partial<CardSnapshot> = {}): CardSnapshot {
  return {
    id,
    oracle_id: id,
    name: id,
    mana_cost: '',
    cmc: 0,
    type_line: 'Creature — Goblin',
    colors: [],
    color_identity: [],
    image_uris: { small: 's', normal: 'n', large: 'l', art_crop: `art-${id}` } as CardSnapshot['image_uris'],
    legalities: {},
    cachedAt: '',
    ...overrides,
  }
}

const card = (scryfallId: string, overrides: Partial<DeckCard> = {}): DeckCard => ({
  scryfallId,
  quantity: 1,
  board: 'mainboard',
  ...overrides,
})

const mapOf = (...snapshots: CardSnapshot[]) => new Map(snapshots.map((s) => [s.id, s]))

describe('buildWallpaperArts', () => {
  it('keeps the given order and carries the artist', () => {
    const arts = buildWallpaperArts([card('b'), card('a')], mapOf(snapshot('a'), snapshot('b', { artist: 'Someone' })))
    expect(arts.map((a) => a.id)).toEqual(['b', 'a'])
    expect(arts[0]).toEqual({ id: 'b', name: 'b', artist: 'Someone', url: 'art-b' })
  })

  it('leaves out basics, tokens, cards without art and cards still loading', () => {
    const arts = buildWallpaperArts(
      [card('land'), card('snow'), card('token', { isToken: true }), card('noArt'), card('loading'), card('ok')],
      mapOf(
        snapshot('land', { type_line: 'Basic Land — Mountain' }),
        snapshot('snow', { type_line: 'Basic Snow Land — Mountain' }),
        snapshot('token'),
        snapshot('noArt', { image_uris: undefined }),
        snapshot('ok'),
      ),
    )
    expect(arts.map((a) => a.id)).toEqual(['ok'])
  })

  it('shows a card on both boards once', () => {
    expect(buildWallpaperArts([card('a'), card('a', { board: 'sideboard' })], mapOf(snapshot('a')))).toHaveLength(1)
  })
})

describe('shuffled', () => {
  it('keeps every item and leaves the original alone', () => {
    const items = [1, 2, 3, 4, 5]
    expect([...shuffled(items)].sort()).toEqual([1, 2, 3, 4, 5])
    expect(items).toEqual([1, 2, 3, 4, 5])
  })
})
