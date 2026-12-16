import { WUBRG, type Color } from '../../utils/colors'

// Reading a card the way the draft screens group it: by its front face, and by printed colour.

/** Satisfied by both ScryfallCard and CardSnapshot. */
type CardLike = { type_line?: string; colors?: string[]; card_faces?: { type_line?: string; colors?: string[] }[] }

export function cardColors(card: CardLike | undefined): string[] {
  if (!card) return []
  return card.colors && card.colors.length > 0 ? card.colors : (card.card_faces?.[0]?.colors ?? [])
}

export function frontType(card: CardLike | undefined): string {
  return card?.card_faces?.[0]?.type_line ?? card?.type_line ?? ''
}

export function isLand(card: CardLike | undefined): boolean {
  return frontType(card).includes('Land')
}

export function isCreature(card: CardLike | undefined): boolean {
  return frontType(card).includes('Creature')
}

/** Cards per colour, counting a gold card once for each of its colours. */
export function countColors(cards: Iterable<{ card: CardLike | undefined; quantity: number }>): Record<Color, number> {
  const counts: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  for (const { card, quantity } of cards) {
    const colors = cardColors(card)
    for (const color of WUBRG) if (colors.includes(color)) counts[color] += quantity
  }
  return counts
}

/** The order colours are listed in, with the swatch each is marked by. */
export const COLOR_GROUPS = [
  { id: 'W', name: 'White', swatch: 'var(--color-w)' },
  { id: 'U', name: 'Blue', swatch: 'var(--color-u)' },
  { id: 'B', name: 'Black', swatch: 'var(--color-b)' },
  { id: 'R', name: 'Red', swatch: 'var(--color-r)' },
  { id: 'G', name: 'Green', swatch: 'var(--color-g)' },
  { id: 'multi', name: 'Multicolor', swatch: '#a58a3c' },
  { id: 'colorless', name: 'Colorless', swatch: 'var(--color-c)' },
  { id: 'land', name: 'Lands', swatch: '#7c6a55' },
] as const

export type ColorGroupId = (typeof COLOR_GROUPS)[number]['id']

export function colorGroupOf(card: CardLike | undefined): ColorGroupId {
  if (isLand(card)) return 'land'
  const colors = cardColors(card)
  if (colors.length > 1) return 'multi'
  return (colors[0] as Color | undefined) ?? 'colorless'
}

export function swatchOf(card: CardLike | undefined): string {
  const id = colorGroupOf(card)
  return COLOR_GROUPS.find((g) => g.id === id)?.swatch ?? 'var(--color-c)'
}
