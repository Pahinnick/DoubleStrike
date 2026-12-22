import type { TableCounter } from '../../net/tableCounters'

/** The counter's footprint on the table, in table pixels. */
export const TABLE_COUNTER_SIZE = { w: 96, h: 108 }

/** Ready-made counters in the "Table counter" menu. Things counted "this turn" clear themselves. */
export const TABLE_COUNTER_PRESETS: Pick<TableCounter, 'label' | 'color' | 'eachTurn'>[] = [
  { label: 'Storm', color: 'blue', eachTurn: true },
  { label: 'Creatures died', color: 'black', eachTurn: true },
  { label: 'Cards drawn', color: 'green', eachTurn: true },
  { label: 'Energy', color: 'gold' },
]
