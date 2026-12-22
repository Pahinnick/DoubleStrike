import { useEffect, useRef, type RefObject } from 'react'
import type { Board } from '../state/types'
import { isDismissableLayerOpen } from './useEscapeToClose'

/** Whether Delete, pressed here, still has text to act on. A search box that kept the focus with its
 *  cursor at the end has nothing ahead of it to delete, so it needn't keep the key from the deck. */
export function textFieldWantsDelete(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return false
  const { selectionStart, selectionEnd, value } = target
  return selectionStart !== value.length || selectionEnd !== value.length
}

/** Delete removes the deck card under the mouse: the same as its Remove action, and undone the same
 *  way with Ctrl+Z. */
export function useDeleteHoveredCard(
  containerRef: RefObject<HTMLElement>,
  onRemove: (scryfallId: string, board: Board) => void,
): void {
  const onRemoveRef = useRef(onRemove)
  onRemoveRef.current = onRemove
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Delete' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      // The next card slides under the mouse as one goes, so holding the key would eat the deck.
      if (event.repeat || textFieldWantsDelete(event.target) || isDismissableLayerOpen()) return
      const card = containerRef.current?.querySelector<HTMLElement>('[data-scryfall-id][data-board]:hover')
      if (!card) return
      event.preventDefault()
      onRemoveRef.current(card.dataset.scryfallId!, card.dataset.board as Board)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [containerRef])
}
