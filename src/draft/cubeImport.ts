import { resolveCardsByIdentifiers } from '../api/scryfall'
import type { ScryfallCard } from '../api/scryfallTypes'
import { saveSnapshots } from '../storage/cardCache'
import type { CubeCard } from './types'

export type ParsedCubeLine = { name: string; quantity: number; sourceLine: string }

const QUANTITY_PREFIX = /^(\d+)\s*x?\s+(.+)$/i

/** Parses a pasted cube list: one card per line, optional leading count ("3x Sol Ring" or
 *  "3 Sol Ring"), otherwise a bare name (quantity 1). Blank lines are ignored. */
export function parseCubeList(text: string): ParsedCubeLine[] {
  const lines: ParsedCubeLine[] = []
  for (const raw of text.split('\n')) {
    const sourceLine = raw.trim()
    if (!sourceLine) continue
    const match = sourceLine.match(QUANTITY_PREFIX)
    if (match) {
      lines.push({ name: match[2].trim(), quantity: parseInt(match[1], 10), sourceLine })
    } else {
      lines.push({ name: sourceLine, quantity: 1, sourceLine })
    }
  }
  return lines
}

/** Splits one CSV line, honouring quoted fields ("Borborygmos, Enraged"). */
function splitCsvLine(line: string): string[] {
  const fields: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch !== '"') field += ch
      else if (line[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = false
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      fields.push(field)
      field = ''
    } else field += ch
  }
  fields.push(field)
  return fields.map((f) => f.trim())
}

/** Turns an uploaded cube file into the same one-card-per-line text the paste box takes. A plain list
 *  passes through; a CSV with a "name" column (Cube Cobra's export and most others) keeps the names,
 *  adds up repeated rows or a count column, and leaves out Cube Cobra's maybeboard. */
export function cubeFileToText(contents: string): string {
  const lines = contents.replace(/^\uFEFF/, '').split(/\r?\n/)
  const first = lines.findIndex((line) => line.trim() !== '')
  if (first === -1) return ''
  const header = splitCsvLine(lines[first]).map((h) => h.toLowerCase())
  const nameAt = header.findIndex((h) => h === 'name' || h === 'card name' || h === 'card')
  if (nameAt === -1 || header.length < 2) return lines.map((line) => line.trim()).filter(Boolean).join('\n')
  const countAt = header.findIndex((h) => h === 'quantity' || h === 'count' || h === 'qty')
  const maybeAt = header.indexOf('maybeboard')
  const counts = new Map<string, number>()
  for (const line of lines.slice(first + 1)) {
    const row = splitCsvLine(line)
    const name = row[nameAt]
    if (!name || (maybeAt !== -1 && row[maybeAt]?.toLowerCase() === 'true')) continue
    const count = countAt === -1 ? 1 : Math.max(1, Number.parseInt(row[countAt], 10) || 1)
    counts.set(name, (counts.get(name) ?? 0) + count)
  }
  return [...counts].map(([name, count]) => (count > 1 ? `${count}x ${name}` : name)).join('\n')
}

/** How alike two names are, 0 to 1 (shared letter pairs) — for ranking "did you mean" suggestions. */
export function nameSimilarity(a: string, b: string): number {
  const pairs = (text: string) => {
    const key = nameKey(text)
    return Array.from({ length: Math.max(0, key.length - 1) }, (_, i) => key.slice(i, i + 2))
  }
  const left = pairs(a)
  const right = pairs(b)
  if (left.length + right.length === 0) return 0
  const rest = [...right]
  let shared = 0
  for (const pair of left) {
    const at = rest.indexOf(pair)
    if (at === -1) continue
    rest.splice(at, 1)
    shared++
  }
  return (2 * shared) / (left.length + right.length)
}

export type ResolvedCubeList = {
  cards: CubeCard[]
  resolvedByName: Map<string, ScryfallCard>
  missing: ParsedCubeLine[]
}

/** Case- and accent-insensitive, so a name typed without its diacritics still matches. */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

/** Thrown when Scryfall couldn't be reached for some of the list — as opposed to cards it
 *  looked up and didn't find, which come back in `missing`. */
export class CubeLookupError extends Error {}

/** Resolves parsed cube lines against Scryfall by name and caches the resolved cards locally,
 *  same as deck import already does. Lines that don't resolve are returned in `missing` for a
 *  fixup UI to offer suggestions on. Throws CubeLookupError if any lookup request failed: those
 *  cards aren't missing, and reporting them as "couldn't find" saved a quietly shorter cube.
 *  `known` (by nameKey) is looked at first, so editing one line doesn't look the rest up again, and
 *  a saved cube keeps the printings it has. */
export async function resolveCubeList(lines: ParsedCubeLine[], known: ReadonlyMap<string, ScryfallCard> = new Map()): Promise<ResolvedCubeList> {
  // A line with a leading number is looked up both ways. "3 Sol Ring" is three Sol Rings, but
  // "1996 World Champion" and "50 Feet of Rope" are card names that start with a number, and
  // only Scryfall can say which reading is a real card.
  const names = new Set<string>()
  for (const line of lines) {
    names.add(line.name)
    if (line.sourceLine !== line.name) names.add(line.sourceLine)
  }
  const unknown = [...names].filter((name) => !known.has(nameKey(name)))
  const { cards: resolved, failed } = await resolveCardsByIdentifiers(unknown.map((name) => ({ name })))
  if (failed.length > 0) throw new CubeLookupError('Scryfall lookup failed')

  // Keyed by full name and by front face: a double-faced card listed as "Delver of Secrets"
  // comes back named "Delver of Secrets // Insectile Aberration".
  const byName = new Map<string, ScryfallCard>(known)
  for (const card of resolved) {
    for (const key of [nameKey(card.name), nameKey(card.name.split(' // ')[0])]) {
      if (!byName.has(key)) byName.set(key, card)
    }
  }

  const cards: CubeCard[] = []
  const missing: ParsedCubeLine[] = []
  for (const line of lines) {
    const asCounted = byName.get(nameKey(line.name))
    const asWholeLine = line.sourceLine !== line.name ? byName.get(nameKey(line.sourceLine)) : undefined
    if (asCounted) {
      cards.push({ scryfallId: asCounted.id, quantity: line.quantity })
    } else if (asWholeLine) {
      cards.push({ scryfallId: asWholeLine.id, quantity: 1 })
    } else {
      missing.push(line)
    }
  }

  if (resolved.length > 0) await saveSnapshots(resolved)
  return { cards, resolvedByName: byName, missing }
}
