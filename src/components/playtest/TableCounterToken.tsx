import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { MAX_COUNTER_LABEL, type TableCounter } from '../../net/tableCounters'
import CardContextMenu from '../shared/CardContextMenu'
import { COUNTER_COLORS, swatchFor } from './counterFormat'
import { useNumberEntry } from './useNumberEntry'

type Props = {
  counter: TableCounter
  /** Where to draw it (this player's view of the table). */
  left: number
  top: number
  zoom: number
  /** Just placed as "Custom…": start by typing its name. */
  startNaming?: boolean
  onNamed?: () => void
  onAdjust: (delta: number) => void
  onEdit: (patch: Partial<Pick<TableCounter, 'label' | 'color' | 'value' | 'eachTurn'>>) => void
  /** Dropped after a drag, at this place in the same view `left`/`top` use. */
  onMove: (left: number, top: number) => void
  onRemove: () => void
}

/** A counter lying on the table: a heavy disc with a number, and a name plate under it. Click the
 *  disc to add one, right-click to take one off, middle-click to type a number, and drag it anywhere.
 *  The plate opens its menu; the × shown on hover, or Delete while hovering, takes it off the table. */
function TableCounterToken({ counter, left, top, zoom, startNaming = false, onNamed, onAdjust, onEdit, onMove, onRemove }: Props) {
  const { middleClick, prompt } = useNumberEntry()
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [naming, setNaming] = useState(startNaming)
  const [hovered, setHovered] = useState(false)
  const onRemoveRef = useRef(onRemove)
  onRemoveRef.current = onRemove
  useEffect(() => {
    if (!hovered || naming) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      // Ahead of the table's own Delete, which would also send any selected cards to the graveyard.
      event.preventDefault()
      event.stopImmediatePropagation()
      onRemoveRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [hovered, naming])
  // Set by a drag so the click that ends it isn't also a +1.
  const draggedRef = useRef(false)
  const typeNumber = middleClick(counter.label, counter.value, (value) => onEdit({ value }), true)

  function startDrag(event: MouseEvent) {
    typeNumber.onMouseDown(event)
    if (event.button !== 0) return
    draggedRef.current = false
    const from = { x: event.clientX, y: event.clientY }
    const offset = (e: globalThis.MouseEvent) => ({ dx: (e.clientX - from.x) / zoom, dy: (e.clientY - from.y) / zoom })
    const move = (e: globalThis.MouseEvent) => {
      if (!draggedRef.current && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 5) return
      draggedRef.current = true
      setDrag(offset(e))
    }
    const up = (e: globalThis.MouseEvent) => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      setDrag(null)
      if (draggedRef.current) onMove(left + offset(e).dx, top + offset(e).dy)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  function finishNaming(label: string) {
    const trimmed = label.trim().slice(0, MAX_COUNTER_LABEL)
    if (trimmed && trimmed !== counter.label) onEdit({ label: trimmed })
    setNaming(false)
    onNamed?.()
  }

  return (
    <div
      className={`table-counter ${drag ? 'is-dragging' : ''}`}
      style={{ left: left + (drag?.dx ?? 0), top: top + (drag?.dy ?? 0), '--counter-color': swatchFor(counter.color) } as CSSProperties}
      // Without its own title it would show the table's.
      title=""
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        className="table-counter__remove"
        aria-label={`Remove ${counter.label} counter`}
        title="Remove from the table (Delete)"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          onRemove()
        }}
      >
        ×
      </button>
      <button
        type="button"
        className="table-counter__disc"
        aria-label={`${counter.label}: ${counter.value}`}
        title="Click: +1 · Right-click: -1 · Middle-click: type a number · Drag to move"
        onMouseDown={startDrag}
        onAuxClick={typeNumber.onAuxClick}
        onClick={(event) => {
          event.stopPropagation()
          if (draggedRef.current) draggedRef.current = false
          else onAdjust(1)
        }}
        onContextMenu={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onAdjust(-1)
        }}
      >
        <span key={counter.value} className="table-counter__value">
          {counter.value}
        </span>
      </button>
      {naming ? (
        <input
          className="table-counter__name"
          aria-label="Counter name"
          defaultValue={counter.label}
          maxLength={MAX_COUNTER_LABEL}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Enter') finishNaming(event.currentTarget.value)
            if (event.key === 'Escape') finishNaming(counter.label)
          }}
          onBlur={(event) => finishNaming(event.currentTarget.value)}
        />
      ) : (
        <button
          type="button"
          className="table-counter__name"
          title={counter.eachTurn ? 'Goes back to 0 each turn. Click for options.' : 'Click for options'}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            setMenu({ x: event.clientX, y: event.clientY })
          }}
        >
          {counter.label}
          {counter.eachTurn && <span className="table-counter__each-turn"> per turn</span>}
        </button>
      )}
      {prompt}
      {menu && (
        <CardContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          actions={[
            { label: 'Reset to 0', onSelect: () => onEdit({ value: 0 }) },
            { label: counter.eachTurn ? 'Stop resetting each turn' : 'Reset each turn', onSelect: () => onEdit({ eachTurn: !counter.eachTurn }) },
            { label: 'Rename', onSelect: () => setNaming(true) },
            { label: 'Color', submenu: COUNTER_COLORS.map((c) => ({ label: c.label, onSelect: () => onEdit({ color: c.id }) })) },
            { label: 'Remove', onSelect: onRemove },
          ]}
        />
      )}
    </div>
  )
}

export default TableCounterToken
