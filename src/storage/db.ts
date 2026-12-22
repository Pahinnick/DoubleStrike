import { createStore } from 'idb-keyval'

// Decks are keyed by `${profileId}::${deckId}` here (see deckRepository.ts) now that decks
// are profile-scoped. This store predates profiles, so pre-existing entries are keyed by
// bare deckId — profileRepository.ts migrates those into the default profile on first run.
export const decksStore = createStore('mtgdb-decks', 'decks')
export const cardSnapshotsStore = createStore('mtgdb-card-snapshots', 'snapshots')
export const tagIndexStore = createStore('mtgdb-tag-index', 'tags')
export const profilesStore = createStore('mtgdb-profiles', 'profiles')
export const soloGameStore = createStore('mtgdb-solo-game', 'saves')
// Each card's cheapest printing, keyed by oracle id. Additive store.
export const cheapestPricesStore = createStore('mtgdb-cheapest-prices', 'prices')
export const saltScoresStore = createStore('mtgdb-salt-scores', 'salt')
export const commanderPopularityStore = createStore('mtgdb-commander-popularity', 'popularity')
// EDHREC's per-commander card recommendations, keyed by commander slug. Additive store, no
// SCHEMA_VERSION bump needed.
export const edhrecRecommendationsStore = createStore('mtgdb-edhrec-recommendations', 'recommendations')
// EDHREC's co-played cards per card (for deck synergy suggestions), keyed by card slug. Additive.
export const edhrecCoplaysStore = createStore('mtgdb-edhrec-coplays', 'coplays')
// Every playable card's rules text (Scryfall Oracle Cards bulk), for the "Similar cards" tab. Additive.
export const cardTextStore = createStore('mtgdb-card-text', 'text')
// Per-deck Commander bracket results (storage/deckBracketCache.ts). Additive.
export const deckBracketsStore = createStore('mtgdb-deck-brackets', 'brackets')
// Draft mode — saved cubes, and later a resumable in-progress draft session. Additive store, no SCHEMA_VERSION bump needed.
export const cubesStore = createStore('mtgdb-cubes', 'cubes')

export const SCHEMA_VERSION = 1
export const SCHEMA_VERSION_KEY = 'mtgdb:schemaVersion'
export const APP_DATA_KEY = 'mtgdb:appData'
// Legacy pre-profile key: the single global "last opened deck" pointer, read once during
// migration so an upgrading user reopens the same deck they last had open.
export const LEGACY_LAST_OPENED_DECK_KEY = 'mtgdb:lastOpenedDeckId'
