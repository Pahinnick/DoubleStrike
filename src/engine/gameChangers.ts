// The official Commander Game Changers list, sorted into Wizards' five categories, as of the
// December 14, 2026 Commander Brackets update (59 cards). Kept here rather than read from Commander
// Spellbook's per-card flag, so the brackets follow the official list the day it changes and can
// tell which Game Changers are fast mana (bracket 3 bans those; bracket 4 allows three).
// When Wizards updates the list, update this file and GAME_CHANGERS_AS_OF.

export const GAME_CHANGERS_AS_OF = 'December 14, 2026'

export type GameChangerCategory = 'disruption' | 'tutor' | 'resourceAdvantage' | 'fastMana' | 'comboPiece'

export const GAME_CHANGER_CATEGORY_LABELS: Record<GameChangerCategory, string> = {
  disruption: 'Disruption',
  tutor: 'Tutor',
  resourceAdvantage: 'Resource advantage',
  fastMana: 'Fast mana',
  comboPiece: 'Combo piece',
}

const CATEGORIES: Record<GameChangerCategory, string[]> = {
  disruption: [
    'Aura Shards',
    'Braids, Cabal Minion',
    'Cyclonic Rift',
    'Drannith Magistrate',
    'Farewell',
    'Fierce Guardianship',
    'Force of Will',
    'Glacial Chasm',
    'Grand Arbiter Augustin IV',
    'Humility',
    'Narset, Parter of Veils',
    'Notion Thief',
    'Opposition Agent',
    'Orcish Bowmasters',
    "Teferi's Protection",
    'Tergrid, God of Fright',
    'The Tabernacle at Pendrell Vale',
  ],
  tutor: [
    'Crop Rotation',
    'Demonic Consultation',
    'Demonic Tutor',
    'Enlightened Tutor',
    'Entomb',
    'Gamble',
    'Gifts Ungiven',
    'Imperial Seal',
    'Intuition',
    'Mystical Tutor',
    'Natural Order',
    'Survival of the Fittest',
    'Tainted Pact',
    'Vampiric Tutor',
    'Worldly Tutor',
  ],
  resourceAdvantage: [
    "Bolas's Citadel",
    'Field of the Dead',
    'Griselbrand',
    "Jeska's Will",
    'Mana Drain',
    'Necropotence',
    'Rhystic Study',
    'Seedborn Muse',
    'Smothering Tithe',
    'Sylvan Primordial',
    'The One Ring',
  ],
  fastMana: [
    'Ancient Tomb',
    'Chrome Mox',
    "Gaea's Cradle",
    'Gemstone Caverns',
    'Grim Monolith',
    "Lion's Eye Diamond",
    'Mana Vault',
    "Mishra's Workshop",
    'Mox Amber',
    'Mox Diamond',
    'Mox Opal',
    "Serra's Sanctum",
  ],
  comboPiece: ['Ad Nauseam', 'Displacer Kitten', "Thassa's Oracle", 'Underworld Breach'],
}

/** Lower-case, straight apostrophes, so "Gaea’s Cradle" and "gaea's cradle" match. */
function normalize(name: string): string {
  return name.trim().toLowerCase().replace(/[‘’]/g, "'")
}

const BY_NAME = new Map<string, { name: string; category: GameChangerCategory }>()
for (const [category, names] of Object.entries(CATEGORIES) as [GameChangerCategory, string[]][]) {
  for (const name of names) BY_NAME.set(normalize(name), { name, category })
}

export const GAME_CHANGER_COUNT = BY_NAME.size

/** The Game Changer a card name refers to, if any. Double-faced cards match on either face. */
export function lookupGameChanger(cardName: string): { name: string; category: GameChangerCategory } | undefined {
  for (const face of [cardName, ...cardName.split(' // ')]) {
    const hit = BY_NAME.get(normalize(face))
    if (hit) return hit
  }
  return undefined
}

/** The Game Changers among these card names (official spelling, sorted, no repeats). */
export function findGameChangers(cardNames: Iterable<string>): { all: string[]; fastMana: string[] } {
  const all = new Set<string>()
  const fastMana = new Set<string>()
  for (const name of cardNames) {
    const hit = lookupGameChanger(name)
    if (!hit) continue
    all.add(hit.name)
    if (hit.category === 'fastMana') fastMana.add(hit.name)
  }
  const sorted = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b))
  return { all: sorted(all), fastMana: sorted(fastMana) }
}
