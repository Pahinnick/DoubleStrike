/**
 * Keeps a click on a button from turning into a drag of the card the button sits on.
 *
 * Deck tiles and rows are draggable, and the browser starts that drag as soon as the mouse moves a
 * few pixels with the button down, even when it was pressed on a "+" inside the tile. The drag then
 * cancels the click, so a quick hand saw most of its clicks on +, − and the ⋮ menu do nothing.
 * Refusing the drag there lets the click finish as normal; everywhere else on the card still drags.
 *
 * Pictures have the same problem on their own: a browser lets any image be dragged, so a card you
 * click to pick (Choose Commander, similar cards) could be dragged off as a picture instead.
 */
const CONTROLS = 'button, select, input, textarea, a[href]'

/** Whether a press here was on a control inside `draggable`, rather than on the draggable itself
 *  (which may be a button too: a card in hand, a search result). */
export function pressedControlInside(pressed: EventTarget | null, draggable: EventTarget | null): boolean {
  if (!(pressed instanceof Element) || !(draggable instanceof Element)) return false
  const control = pressed.closest(CONTROLS)
  return control !== null && control !== draggable && draggable.contains(control)
}

/** A picture or link the browser would drag by itself, not part of anything we made draggable. */
export function isNativeDrag(target: EventTarget | null): boolean {
  return target instanceof Element && target.matches('img, a[href]') && target.closest('[draggable="true"]') === null
}

export function installButtonDragGuard(): void {
  let pressed: EventTarget | null = null
  window.addEventListener('pointerdown', (event) => (pressed = event.target), true)
  window.addEventListener(
    'dragstart',
    (event) => {
      if (!pressedControlInside(pressed, event.target) && !isNativeDrag(event.target)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    true,
  )
}
