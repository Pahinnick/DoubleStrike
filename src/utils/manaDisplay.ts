/** The symbols of a Scryfall mana cost string, e.g. '{2}{R}{R}' → ['2', 'R', 'R']. */
export function costSymbols(manaCost: string | undefined): string[] {
  return [...(manaCost ?? '').matchAll(/\{([^}]+)\}/g)].map((m) => m[1])
}

/** An average turn as a short label ('T2.4', 'T10+' when never) and a speed tier for its pill's color. */
export function turnLabel(avgTurn: number | null): { text: string; tier: 'fast' | 'mid' | 'slow' } {
  if (avgTurn === null) return { text: 'T10+', tier: 'slow' }
  return { text: `T${avgTurn.toFixed(1)}`, tier: avgTurn < 2.5 ? 'fast' : avgTurn < 4.5 ? 'mid' : 'slow' }
}
