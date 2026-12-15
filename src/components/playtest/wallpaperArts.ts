import type { DeckCard } from '../../state/types'
import { getSnapshotImage, type CardSnapshot } from '../../storage/cardCache'

export type WallpaperArt = { id: string; name: string; artist?: string; url: string }

/** Fisher–Yates on a copy. */
export function shuffled<T>(items: T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** The art to cycle through, in the order given: one entry per printing that has art, leaving out
 *  tokens and basic lands (a deck with 35 of those would show little else). */
export function buildWallpaperArts(cards: DeckCard[], snapshots: Map<string, CardSnapshot>): WallpaperArt[] {
  const arts: WallpaperArt[] = []
  const seen = new Set<string>()
  for (const card of cards) {
    if (card.isToken || seen.has(card.scryfallId)) continue
    const snapshot = snapshots.get(card.scryfallId)
    const url = snapshot && getSnapshotImage(snapshot)?.art_crop
    if (!snapshot || !url || /^Basic\b/.test(snapshot.type_line)) continue
    seen.add(card.scryfallId)
    arts.push({ id: card.scryfallId, name: snapshot.name.split(' // ')[0], artist: snapshot.artist, url })
  }
  return arts
}
