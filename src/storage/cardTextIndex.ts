import { get, set } from 'idb-keyval'
import { getBulkDataInfo } from '../api/scryfall'
import { buildTextIndex, type TextCard, type TextIndex } from '../engine/similarText'
import { cardTextStore } from './db'

/**
 * Every playable card's rules text, for the right-click panel's "Similar cards" tab (see
 * engine/similarText.ts). From Scryfall's Oracle Cards bulk file — one entry per card (~30k),
 * gzipped JSONL, ~25 MB over the wire — downloaded straight from its CDN the same way
 * storage/tagIndex.ts gets the Oracle Tags file, trimmed to the few fields comparing needs, and
 * cached in IndexedDB for a month (rules text barely changes; new sets add cards). The searchable
 * index is rebuilt from that in memory once per session (a second or two).
 */
const CORPUS_KEY = 'oracle-text-corpus'
const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000

type CorpusSnapshot = { builtAt: string; cards: TextCard[] }

/** What Scryfall's Oracle Cards file holds per line that we read. */
type RawOracleCard = {
  oracle_id?: string
  name?: string
  oracle_text?: string
  type_line?: string
  cmc?: number
  layout?: string
  set_type?: string
  games?: string[]
  card_faces?: { oracle_text?: string; type_line?: string }[]
}

// Not cards anyone puts in a deck: tokens, emblems, art cards, planes and the like.
const SKIP_LAYOUTS = new Set(['token', 'double_faced_token', 'emblem', 'art_series', 'scheme', 'planar', 'vanguard'])
const SKIP_SET_TYPES = new Set(['token', 'memorabilia', 'funny', 'minigame'])

/** The trimmed card, or null for anything that shouldn't be suggested. Exported for tests. */
export function toTextCard(raw: RawOracleCard): TextCard | null {
  if (!raw.oracle_id || !raw.name) return null
  if (raw.layout && SKIP_LAYOUTS.has(raw.layout)) return null
  if (raw.set_type && SKIP_SET_TYPES.has(raw.set_type)) return null
  // Digital-only cards (Alchemy rebalances and the like) can't go in a paper deck.
  if (raw.games && !raw.games.includes('paper')) return null
  const faces = raw.card_faces ?? []
  const text = raw.oracle_text ?? faces.map((f) => f.oracle_text ?? '').join('\n')
  const typeLine = raw.type_line ?? faces.map((f) => f.type_line ?? '').join(' // ')
  return { oracleId: raw.oracle_id, name: raw.name, text, typeLine, cmc: raw.cmc ?? 0 }
}

async function downloadCorpus(): Promise<TextCard[]> {
  const bulkInfo = await getBulkDataInfo('oracle_cards')
  const response = await fetch(bulkInfo.jsonl_download_uri)
  if (!response.ok || !response.body) throw new Error(`Failed to download Oracle Cards bulk data: ${response.status}`)
  // Served as application/gzip with no Content-Encoding, so it arrives compressed — see
  // storage/tagIndex.ts for the same handling and why it's streamed per line.
  const reader = response.body.pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader()
  const cards: TextCard[] = []
  const take = (line: string) => {
    if (!line.trim()) return
    const card = toTextCard(JSON.parse(line) as RawOracleCard)
    if (card) cards.push(card)
  }
  let pending = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const lines = (pending + value).split('\n')
    pending = lines.pop() ?? ''
    lines.forEach(take)
  }
  take(pending)
  return cards
}

let indexPromise: Promise<TextIndex> | undefined

/** The ready-to-query index: from cache when fresh, else downloaded (first time ~25 MB). Shared by
 *  every caller; a failed attempt is forgotten so the next one retries. */
export function loadCardTextIndex(): Promise<TextIndex> {
  if (!indexPromise) {
    indexPromise = (async () => {
      const cached = await get<CorpusSnapshot>(CORPUS_KEY, cardTextStore)
      if (cached && Date.now() - new Date(cached.builtAt).getTime() <= STALE_AFTER_MS) return buildTextIndex(cached.cards)
      const cards = await downloadCorpus()
      await set(CORPUS_KEY, { builtAt: new Date().toISOString(), cards } satisfies CorpusSnapshot, cardTextStore)
      return buildTextIndex(cards)
    })().catch((err: unknown) => {
      indexPromise = undefined
      throw err
    })
  }
  return indexPromise
}

/** Whether the card text is already on this computer (so opening the tab won't download it). */
export async function hasCachedCardText(): Promise<boolean> {
  return (await get<CorpusSnapshot>(CORPUS_KEY, cardTextStore)) !== undefined
}
