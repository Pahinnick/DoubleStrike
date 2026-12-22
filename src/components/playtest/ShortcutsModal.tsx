import { useEscapeToClose } from '../../hooks/useEscapeToClose'

type Shortcut = { keys: string; description: string }

const KEYBOARD_SHORTCUTS: Shortcut[] = [
  { keys: 'W A S D', description: 'Pan the camera' },
  { keys: '1 – 6', description: 'Center the camera on that seat (multiplayer pod only)' },
  { keys: '0', description: 'Fit the whole table in view (multiplayer pod only)' },
  {
    keys: 'F',
    description:
      'Flip the hovered double-faced card to its other face (in play or in hand — or click the ↻ button on the card); for any other card, turn it face down/up instead — or, hovering the library, flip its top card face-up/down',
  },
  { keys: 'R', description: 'Shuffle your library (while hovering the library pile)' },
  { keys: 'Q or E', description: 'Tap/untap the hovered card in play — same as clicking it (in a multi-selection, taps the whole group)' },
  { keys: 'T', description: 'Tap/untap the current multi-selection, all together' },
  { keys: 'Ctrl+Z / Cmd+Z', description: 'Undo' },
  { keys: 'Ctrl+Y or Ctrl+Shift+Z / Cmd+Shift+Z', description: 'Redo' },
  { keys: 'Esc', description: 'Close the open menu/dialog, or clear the current multi-selection' },
  {
    keys: 'F9',
    description:
      'Copy a debug snapshot of the table to the clipboard — press it if cards ever stop responding, then paste the result into a bug report',
  },
  { keys: 'Delete / Backspace', description: 'Send the hovered card (hand or battlefield), or the whole multi-selection, to the graveyard' },
]

const MOUSE_SHORTCUTS: Shortcut[] = [
  { keys: 'Middle-click a counter', description: 'Type its number in directly: card counters, power/toughness, life, poison, commander damage, floating mana' },
  { keys: 'Drag a card close to another', description: 'It lines up beside, above or below that card' },
  { keys: 'Drop an Equipment, Aura, artifact or enchantment on a card', description: 'Attaches it there. Drag it off, or right-click it and pick Unattach, to take it off again' },
  { keys: 'Alt while dropping a card', description: 'Puts it down exactly there, without lining up or attaching' },
  { keys: 'Click / right-click a counter on the table', description: '+1 / -1. Drag it anywhere, click its name for more, and use its × (or Delete while hovering) to take it off the table' },
  { keys: 'Alt + scroll over a card', description: 'Resize the hover-preview popup' },
  { keys: 'Alt + click empty battlefield', description: 'Ping that spot for everyone in the pod' },
  { keys: 'Alt + click a card', description: 'Flash-highlight that card for everyone in the pod' },
  { keys: 'Shift + click a card', description: 'Add/remove it from the multi-select group' },
  { keys: 'Click a card in the current multi-selection', description: 'Tap/untap the whole selection together (same as the T shortcut)' },
  { keys: 'Shift + drag empty battlefield', description: 'Box-select every card in the box, hand cards included' },
  { keys: 'Shift + click a card', description: 'Add it to (or take it out of) the selection, on the battlefield or in hand' },
  { keys: 'Right-click your library, graveyard or exile', description: "That zone's actions: draw, scry, mill, exile X, dredge, shuffle in, search, and more" },
  { keys: 'Right-click empty battlefield', description: 'Create a token at that point' },
  { keys: 'Right-click a card', description: 'Open its actions menu (tap, counters, flip, etc.)' },
  {
    keys: 'Left/right-click a counter pile',
    description:
      'Add or remove one — for a power/toughness pile, click the power or toughness number to move just that stat, or the "/" between them to move both',
  },
  {
    keys: 'Drag the top of your library',
    description:
      'Send it straight to any zone or the battlefield — works face down too (you won\'t see it while dragging), or reveal it first (Actions menu / F). "Look at Top N" shows several at once, each draggable the same way',
  },
]

type Props = {
  onClose: () => void
}

function ShortcutsModal({ onClose }: Props) {
  useEscapeToClose(onClose)
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={onClose}>
      <div className="modal-content shortcuts-modal" onClick={(event) => event.stopPropagation()}>
        <h2>Shortcuts</h2>
        <h3>Keyboard</h3>
        <ul className="shortcuts-modal__list">
          {KEYBOARD_SHORTCUTS.map((s) => (
            <li key={s.keys}>
              <kbd>{s.keys}</kbd>
              <span>{s.description}</span>
            </li>
          ))}
        </ul>
        <h3>Mouse</h3>
        <ul className="shortcuts-modal__list">
          {MOUSE_SHORTCUTS.map((s) => (
            <li key={s.keys}>
              <kbd>{s.keys}</kbd>
              <span>{s.description}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

export default ShortcutsModal
