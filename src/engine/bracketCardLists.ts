// Which cards count as mass land denial or an extra turn for a deck's bracket.
//
// Commander Spellbook's flags for these are Scryfall's community tags, which cover any card that
// touches lands or turns in some way: Liliana of the Veil is tagged because her ultimate can hit
// lands, Emrakul, the Promised End because it gives an opponent a turn. Mass land denial alone puts
// a deck in bracket 5, so the tags are too broad to use as they are.
//
// Wizards' definition: cards that regularly destroy, exile or bounce lands, keep lands tapped, or
// change what mana lands produce, for four or more lands per player, without replacing them.
// Every tagged card was reviewed in December 2026; the split matches the one Archidekt uses.
// A tagged card that is in neither list (a newer card) counts until it's reviewed here.

/** Tagged cards that fit Wizards' definition. */
const MASS_LAND_DENIAL = [
  'Acid Rain',
  'Apocalypse',
  'Armageddon',
  'Back to Basics',
  'Bearer of the Heavens',
  'Bend or Break',
  'Blood Moon',
  'Boil',
  'Boiling Seas',
  'Boom // Bust',
  'Break the Ice',
  'Cataclysm',
  'Catastrophe',
  'Choke',
  'Contamination',
  'Conversion',
  'Curse of Marit Lage',
  'Death Cloud',
  'Decree of Annihilation',
  'Desolation Angel',
  'Destructive Force',
  'Devastating Dreams',
  'Devastation',
  'Dimensional Breach',
  'Epicenter',
  'Fall of the Thran',
  'Flashfires',
  "Freyalise's Radiance",
  'Glaciers',
  'Global Ruin',
  'Hall of Gemstone',
  'Harbinger of the Seas',
  'Hokori, Dust Drinker',
  'Illusionary Terrain',
  'Impending Disaster',
  'Infernal Darkness',
  'Jokulhaups',
  'Keldon Firebombers',
  'Magus of the Moon',
  'Myojin of Infinite Rage',
  'Naked Singularity',
  'Obliterate',
  'Omen of Fire',
  'Ravages of War',
  "Razia's Purification",
  'Reality Twist',
  'Realm Razer',
  'Rising Waters',
  'Ritual of Subdual',
  'Ruination',
  'Soulscour',
  'Stasis',
  'Static Orb',
  'Stench of Evil',
  'Storm Cauldron',
  'Sunder',
  'Tectonic Break',
  'Thoughts of Ruin',
  'Tsunami',
  'Wildfire',
  'Winter Moon',
  'Winter Orb',
  'Worldfire',
  'Worldpurge',
  'Worldslayer',
]

/** Tagged cards that don't: they hit one player, a few lands, or lands only in passing. */
const NOT_MASS_LAND_DENIAL = [
  'Ajani Vengeant',
  'Avalanche',
  'Balance',
  'Balancing Act',
  'Burning Sands',
  'Burning of Xinye',
  'Chaos Moon',
  'Cleansing',
  'Curse of the Cabal',
  'Desolation',
  'Destructive Flow',
  'Dovin Baan',
  'Drought',
  'Earthlink',
  'Equipoise',
  'Gideon, Champion of Justice',
  'Gilt-Leaf Archdruid',
  'Land Equilibrium',
  'Liliana of the Veil',
  'Liliana, Dreadhorde General',
  'Limited Resources',
  'Magus of the Balance',
  'Mana Breach',
  'Mana Vortex',
  'Mist of Stagnation',
  "Nature's Wrath",
  'Nicol Bolas, Planeswalker',
  'Number Crunch',
  'Once More with Feeling',
  'Overburden',
  'Pox',
  'Pox Plague',
  'Price of Glory',
  'Quicksilver Fountain',
  'Raiding Party',
  'Rakdos the Defiler',
  'Razing Snidd',
  'Restore Balance',
  'Rumbling Crescendo',
  'Shivan Harvest',
  'Stoneshaker Shaman',
  'Strategy, Schmategy',
  'Sway of the Stars',
  'Tainted Aether',
  'Temporal Distortion',
  "Thieves' Auction",
  "Tsabo's Web",
  'Upheaval',
  'Volcanic Awakening',
  'Wake of Destruction',
  'Whims of the Fates',
  'Zhao, the Moon Slayer',
]

/** Tagged cards that give an opponent the turn, or only pay back a turn you skipped. */
const NOT_EXTRA_TURN = [
  'Emrakul, the Promised End',
  'Magosi, the Waterveil',
  'Perch Protection',
  'Phone a Friend',
  'Wormfang Manta',
]

/** Every way a card may be written: the full name and either face, lower-case, straight apostrophes. */
function spellings(name: string): string[] {
  return [name, ...name.split(' // ')].map((n) => n.trim().toLowerCase().replace(/[‘’]/g, "'"))
}

function matcher(names: string[]): (cardName: string) => boolean {
  const known = new Set(names.flatMap(spellings))
  return (cardName) => spellings(cardName).some((n) => known.has(n))
}

export const isMassLandDenial = matcher(MASS_LAND_DENIAL)
export const isReviewedNotMassLandDenial = matcher(NOT_MASS_LAND_DENIAL)
export const isReviewedNotExtraTurn = matcher(NOT_EXTRA_TURN)
