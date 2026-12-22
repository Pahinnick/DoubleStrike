import { useEffect, useRef, useState, type ReactNode } from 'react'

export type ZoneDrawerAction = {
  /** Plain text, or a function of the drawer's current count for the "X" actions. */
  label: string | ((count: number) => string)
  onSelect: (count: number) => void
  /** Leave the drawer open afterwards — for toggles like "Look at top card". */
  keepOpen?: boolean
  /** Ask for a different number first, inside the drawer (Cascade's mana value isn't a card
   *  count): the drawer swaps to this question, then runs onSelect with the answer. */
  ask?: { question: string; confirm: (n: number) => string; initial: number; min?: number }
}

type Props = {
  title: string
  /** Distance from the viewport's top and right edges, so it sits just left of the zone piles. */
  top: number
  right: number
  /** Starting value for "How many cards?"; omit when the zone has no counted actions. */
  initialCount?: number
  counted: ZoneDrawerAction[]
  other: ZoneDrawerAction[]
  onClose: () => void
}

const MAX_COUNT = 99

/** A "−  [n]  +" row with a typeable box, shared by the drawer's card count and its asks. */
function NumberRow({ label, value, min, onChange, autoFocus }: { label: string; value: number; min: number; onChange: (n: number) => void; autoFocus?: boolean }) {
  const [text, setText] = useState(String(value))
  const set = (n: number) => {
    const next = Math.min(MAX_COUNT, Math.max(min, n))
    onChange(next)
    setText(String(next))
  }
  return (
    <div className="zone-drawer__count">
      <span>{label}</span>
      <button type="button" aria-label="One fewer" onClick={() => set(value - 1)}>
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={text}
        autoFocus={autoFocus}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, '').slice(0, 2)
          setText(digits)
          if (digits) onChange(Math.min(MAX_COUNT, Math.max(min, Number(digits))))
        }}
        onBlur={() => setText(String(value))}
        onFocus={(event) => event.target.select()}
      />
      <button type="button" aria-label="One more" onClick={() => set(value + 1)}>
        +
      </button>
    </div>
  )
}

/** Right-click on a zone pile opens this drawer beside the zone rail, in place of a plain menu:
 *  one "How many cards?" number shared by every X action (Draw 3, Mill 3, …), the same layout the
 *  phone app uses for its library sheet. Closes on Escape, on a click outside, or after an action. */
function ZoneDrawer({ title, top, right, initialCount = 1, counted, other, onClose }: Props) {
  const [count, setCount] = useState(initialCount)
  // An action with its own question (Cascade) swaps the drawer to that question until answered.
  const [asking, setAsking] = useState<{ action: ZoneDrawerAction; value: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [onClose])

  const label = (action: ZoneDrawerAction) => (typeof action.label === 'function' ? action.label(count) : action.label)
  const run = (action: ZoneDrawerAction) => {
    if (action.ask) {
      setAsking({ action, value: action.ask.initial })
      return
    }
    action.onSelect(count)
    if (!action.keepOpen) onClose()
  }

  const shell = (heading: string, headButton: { text: string; onClick: () => void }, body: ReactNode) => (
    <div ref={ref} className="zone-drawer" role="dialog" aria-label={heading} style={{ top, right }} onContextMenu={(event) => event.preventDefault()}>
      <div className="zone-drawer__head">
        <h3>{heading}</h3>
        <button type="button" onClick={headButton.onClick}>
          {headButton.text}
        </button>
      </div>
      {body}
    </div>
  )

  const ask = asking?.action.ask
  if (asking && ask) {
    const { action, value } = asking
    return shell(
      label(action).replace(/…$/, ''),
      { text: 'Back', onClick: () => setAsking(null) },
      <form
        className="zone-drawer__ask-form"
        onSubmit={(event) => {
          event.preventDefault()
          action.onSelect(value)
          onClose()
        }}
      >
        <NumberRow label={ask.question} value={value} min={ask.min ?? 0} onChange={(n) => setAsking({ action, value: n })} autoFocus />
        <button type="submit" className="zone-drawer__primary zone-drawer__wide">
          {ask.confirm(value)}
        </button>
      </form>,
    )
  }

  return shell(
    title,
    { text: 'Close', onClick: onClose },
    <>
      {counted.length > 0 && (
        <>
          <NumberRow label="How many cards?" value={count} min={1} onChange={setCount} />
          <div className="zone-drawer__grid">
            {counted.map((action, i) => (
              <button key={i} type="button" onClick={() => run(action)}>
                {label(action)}
              </button>
            ))}
          </div>
          <hr className="zone-drawer__rule" />
        </>
      )}
      <div className="zone-drawer__grid">
        {other.map((action, i) => (
          <button key={i} type="button" onClick={() => run(action)}>
            {label(action)}
          </button>
        ))}
      </div>
    </>,
  )
}

/** Shown when a library search closes: searching means shuffling afterward, so the choice is put
 *  in front of the player, docked where the search was, instead of left to memory (or the R key).
 *  Not forced — some effects put a card on top after the search and want the order kept. */
export function ShuffleAsk({ whose, onShuffle, onClose }: { /** Whose library, when it isn't yours. */ whose?: string; onShuffle: () => void; onClose: () => void }) {
  const library = whose ? `${whose}'s library` : 'your library'
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="zone-drawer zone-drawer--docked zone-drawer--ask" role="dialog" aria-label={`Shuffle ${library}?`}>
      <div className="zone-drawer__head">
        <h3>Shuffle {library}?</h3>
      </div>
      <p className="zone-drawer__note">You searched {library}. Most search effects shuffle it afterward.</p>
      <div className="zone-drawer__grid">
        <button type="button" className="zone-drawer__primary" onClick={onShuffle} autoFocus>
          Shuffle
        </button>
        <button type="button" onClick={onClose}>
          Leave as is
        </button>
      </div>
    </div>
  )
}

export default ZoneDrawer
