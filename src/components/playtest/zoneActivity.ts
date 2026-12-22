import type { ZoneActivity } from '../../net/protocol'

const VERB: Record<ZoneActivity['what'], (n?: number) => string> = {
  search: () => 'searching',
  scry: (n) => `scrying ${n ?? ''}`,
  surveil: (n) => `surveilling ${n ?? ''}`,
  cascade: () => 'cascading',
  look: (n) => (n ? `looking at top ${n}` : 'looking'),
  bottom: (n) => `looking at bottom ${n ?? ''}`,
}

/** "scrying 3" for a player in their own zone, "Sam: searching" for someone in another's. */
export function describeActivity(activity: ZoneActivity, who?: string): string {
  const verb = VERB[activity.what](activity.count).trim()
  return who ? `${who}: ${verb}` : verb
}
