import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchCheapestPrices, getCastingManaCost, getDisplayImage, searchAllPrints } from './scryfall'
import type { ScryfallCard } from './scryfallTypes'

function makeCard(overrides: Partial<ScryfallCard>): ScryfallCard {
  return {
    id: 'test-id',
    oracle_id: 'test-oracle-id',
    name: 'Test Card',
    layout: 'normal',
    cmc: 0,
    type_line: 'Creature',
    color_identity: [],
    legalities: {},
    ...overrides,
  }
}

describe('getCastingManaCost', () => {
  it('returns the top-level mana_cost when present', () => {
    const card = makeCard({ mana_cost: '{2}{U}{U}' })
    expect(getCastingManaCost(card)).toBe('{2}{U}{U}')
  })

  it('falls back to the front face mana_cost for DFCs', () => {
    const card = makeCard({
      mana_cost: '',
      layout: 'transform',
      card_faces: [
        { name: 'Front', mana_cost: '{1}{B}' },
        { name: 'Back', mana_cost: '' },
      ],
    })
    expect(getCastingManaCost(card)).toBe('{1}{B}')
  })

  it('prefers the front face cost over a combined split/adventure top-level string', () => {
    // Scryfall gives split/adventure cards a top-level mana_cost like
    // "{1}{R} // {1}{U}" that is not a single parseable cost; card_faces
    // must win whenever present.
    const card = makeCard({
      mana_cost: '{1}{R} // {1}{U}',
      layout: 'split',
      card_faces: [
        { name: 'Fire', mana_cost: '{1}{R}' },
        { name: 'Ice', mana_cost: '{1}{U}' },
      ],
    })
    expect(getCastingManaCost(card)).toBe('{1}{R}')
  })

  it('returns an empty string when no cost is available on either side', () => {
    const card = makeCard({ mana_cost: '', card_faces: undefined })
    expect(getCastingManaCost(card)).toBe('')
  })
})

describe('getDisplayImage', () => {
  it('returns top-level image_uris when present', () => {
    const card = makeCard({ image_uris: { small: 's', normal: 'n', large: 'l' } })
    expect(getDisplayImage(card)?.normal).toBe('n')
  })

  it('returns the front face image for DFCs by default', () => {
    const card = makeCard({
      card_faces: [
        { name: 'Front', mana_cost: '', image_uris: { small: 's1', normal: 'n1', large: 'l1' } },
        { name: 'Back', mana_cost: '', image_uris: { small: 's2', normal: 'n2', large: 'l2' } },
      ],
    })
    expect(getDisplayImage(card)?.normal).toBe('n1')
    expect(getDisplayImage(card, 'back')?.normal).toBe('n2')
  })

  it('returns undefined when there are no images anywhere', () => {
    const card = makeCard({})
    expect(getDisplayImage(card)).toBeUndefined()
  })
})

describe('fetched cards', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("fill in a reversible card's missing top-level type line from its face", async () => {
    // Shaped like Scryfall's reversible shocklands (Lorwyn Eclipsed): no top-level type_line.
    const reversible = { ...makeCard({ id: 'rev-1', name: 'Blood Crypt // Blood Crypt', layout: 'reversible_card' }), type_line: undefined }
    reversible.card_faces = [
      { name: 'Blood Crypt', mana_cost: '', type_line: 'Land — Swamp Mountain' },
      { name: 'Blood Crypt', mana_cost: '', type_line: 'Land — Swamp Mountain' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ object: 'list', has_more: false, data: [reversible] }), { status: 200 })),
    )
    const [card] = await searchAllPrints('set:ecl is:booster')
    expect(card.type_line).toBe('Land — Swamp Mountain')
  })
})

describe('fetchCheapestPrices', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('answers for every card: its price, or null when no printing has one', async () => {
    const plain = makeCard({ id: 'a', oracle_id: 'o1', prices: { usd: '0.68', usd_foil: '0.32' } })
    const reversible = { ...makeCard({ id: 'b', prices: { usd: '7.30' } }), oracle_id: undefined, card_faces: [{ name: 'x', mana_cost: '', oracle_id: 'o2' }] }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [plain, reversible] }), { status: 200 })))
    expect([...(await fetchCheapestPrices(['o1', 'o2', 'o3']))]).toEqual([['o1', 0.32], ['o2', 7.3], ['o3', null]])
  })

  it('keeps each search under 1000 characters, and leaves out cards whose search failed', async () => {
    const ids = Array.from({ length: 20 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`)
    const queries: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        queries.push(new URL(url).searchParams.get('q')!)
        const status = queries.length === 1 ? 500 : 404
        return new Response(JSON.stringify({ status, code: 'x', details: '' }), { status })
      }),
    )
    const prices = await fetchCheapestPrices(ids)
    expect(queries).toHaveLength(2)
    expect(Math.max(...queries.map((q) => q.length))).toBeLessThan(1000)
    expect([...prices]).toEqual([[ids[18], null], [ids[19], null]])
  })
})
