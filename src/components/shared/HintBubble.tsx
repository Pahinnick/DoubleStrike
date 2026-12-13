import { useId, type ReactNode } from 'react'
import './hintBubble.css'

/** A small "i" that shows an explanation on hover or keyboard focus — for a section whose
 *  numbers need a few sentences of context that would clutter it if always on screen. */
function HintBubble({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return (
    <span className="hint-bubble" tabIndex={0} aria-label={label} aria-describedby={id}>
      <span aria-hidden="true">i</span>
      <span role="tooltip" id={id} className="hint-bubble__text">
        {children}
      </span>
    </span>
  )
}

export default HintBubble
