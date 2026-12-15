import { useCallback, useSyncExternalStore, type ReactNode } from 'react'
import Chevron from '../shared/Chevron'

// Which Stats panel sections the player has folded away, remembered on this machine across decks
// and restarts. Each section has a fixed id; anything not in the list is open, except ids listed in
// CLOSED_BY_DEFAULT, which start folded until the player opens them.

const STORAGE_KEY = 'doublestrike.stats.sections'

/** Optional information that starts folded: the player opens it when they want it. */
const CLOSED_BY_DEFAULT = new Set(['bracket', 'bracket-details'])

type Saved = Record<string, boolean>

let saved: Saved = load()
const listeners = new Set<() => void>()

function load(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'boolean')) as Saved
  } catch {
    return {}
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setCollapsed(id: string, collapsed: boolean) {
  saved = { ...saved, [id]: collapsed }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
  } catch {
    // Storage full or blocked: the choice still holds until the app closes.
  }
  for (const listener of listeners) listener()
}

/** Whether a section is folded, and a function to flip it. */
export function useSectionCollapsed(id: string): [boolean, () => void] {
  const collapsed = useSyncExternalStore(subscribe, () => saved[id] ?? CLOSED_BY_DEFAULT.has(id))
  const toggle = useCallback(() => setCollapsed(id, !(saved[id] ?? CLOSED_BY_DEFAULT.has(id))), [id])
  return [collapsed, toggle]
}

type HeadingProps = {
  collapsed: boolean
  onToggle: () => void
  children: ReactNode
  /** Shown next to the title only while folded, e.g. the bracket number. */
  summary?: ReactNode
}

/** A section's h3, as a button that folds and unfolds the section. */
export function CollapsibleHeading({ collapsed, onToggle, children, summary }: HeadingProps) {
  return (
    <h3 className="stats-collapsible">
      <button type="button" className="stats-collapsible__toggle" aria-expanded={!collapsed} onClick={onToggle}>
        <Chevron className="stats-collapsible__chevron" />
        {children}
        {collapsed && summary ? <span className="stats-collapsible__summary">{summary}</span> : null}
      </button>
    </h3>
  )
}
