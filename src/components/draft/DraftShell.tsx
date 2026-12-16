import { useState, type ReactNode } from 'react'
import { useProfiles } from '../../state/ProfileContext'
import HelpModal from '../help/HelpModal'
import SettingsModal from '../settings/SettingsModal'
import Chevron from '../shared/Chevron'
import { useSectionCollapsed } from '../stats/collapsibleSection'
import './draft.css'

const STEPS = ['Room', 'Picks', 'Deck and matches'] as const

type ShellProps = {
  title: string
  /** Which of the three steps we're on, 1 to 3. Left out before joining a room. */
  step?: 1 | 2 | 3
  /** The main button, if this screen has one. */
  primary?: ReactNode
  /** Quieter buttons: leaving, going back. */
  actions: ReactNode
  hidden?: boolean
  children: ReactNode
}

/** The frame every draft screen sits in: the app's own top bar, then panes side by side. */
function DraftShell({ title, step, primary, actions, hidden, children }: ShellProps) {
  const { activeProfileId, profiles } = useProfiles()
  const playerName = profiles.find((p) => p.id === activeProfileId)?.name ?? 'Player'
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  return (
    <div className="draft-shell" hidden={hidden}>
      <header className="app-header draft-shell__header">
        <div className="app-header__group app-header__brand">
          <h1>DoubleStrike</h1>
          <span className="draft-shell__player">{playerName}</span>
        </div>
        <div className="app-header__group app-header__deck">
          <span className="app-header__deck-name" title={title}>
            {title}
          </span>
        </div>
        {step && (
          <ol className="app-header__group draft-steps" aria-label="Draft steps">
            {STEPS.map((label, i) => (
              <li key={label} aria-current={i + 1 === step ? 'step' : undefined}>
                {i + 1}. {label}
              </li>
            ))}
          </ol>
        )}
        {primary && <div className="app-header__group">{primary}</div>}
        <div className="app-header__group">{actions}</div>
        <div className="app-header__group app-header__icons">
          <button type="button" className="app-header__help" aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)}>
            ⚙
          </button>
          <button type="button" className="app-header__help" aria-label="Help" title="Help" onClick={() => setHelpOpen(true)}>
            ?
          </button>
        </div>
      </header>
      <main className="draft-shell__main">{children}</main>
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
    </div>
  )
}

type PaneProps = {
  label: string
  /** 'main' takes the space that's left; the sides are fixed and scroll on their own. */
  side?: 'left' | 'right' | 'main'
  children: ReactNode
}

export function DraftPane({ label, side = 'main', children }: PaneProps) {
  return (
    <section className={`draft-pane draft-pane--${side}`} aria-label={label}>
      {children}
    </section>
  )
}

type GroupProps = {
  /** Remembered folded or open under this name, like the Stats panel's sections. */
  id: string
  title: string
  count?: ReactNode
  children: ReactNode
}

/** A foldable box, the same as the deck list's categories and the Stats panel's sections. */
export function DraftGroup({ id, title, count, children }: GroupProps) {
  const [collapsed, toggle] = useSectionCollapsed(`draft-${id}`)
  return (
    <section className={`draft-group${collapsed ? ' is-collapsed' : ''}`}>
      <h3>
        <button type="button" className="draft-group__toggle" aria-expanded={!collapsed} onClick={toggle}>
          <Chevron className="draft-group__chevron" />
          <span>{title}</span>
          <span className="draft-rule" aria-hidden="true" />
          {count !== undefined && <span className="draft-pill">{count}</span>}
        </button>
      </h3>
      {!collapsed && <div className="draft-group__body">{children}</div>}
    </section>
  )
}

type StepperProps = { label: string; value: number; min: number; max: number; onChange: (value: number) => void }

/** A number with − and + buttons. */
export function Stepper({ label, value, min, max, onChange }: StepperProps) {
  return (
    <div className="draft-stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" aria-label={`${label}: one fewer`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <strong aria-live="polite">{value}</strong>
      <button type="button" aria-label={`${label}: one more`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  )
}

export function StatTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="draft-tile">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

/** The coloured one-line verdict at the top of a side pane. */
export function StatusNote({ tone, children }: { tone: 'good' | 'warn' | 'bad' | 'info' | 'plain'; children: ReactNode }) {
  return (
    <div className={`draft-note draft-note--${tone}`} role="status">
      {children}
    </div>
  )
}

export default DraftShell
