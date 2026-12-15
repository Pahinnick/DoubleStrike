import { useCallback, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import NumberInputPrompt from "./NumberInputPrompt";

type Entry = {
  x: number;
  y: number;
  label: string;
  current: number;
  allowNegative: boolean;
  /** Called with the typed number (the new total, not a change). */
  apply: (value: number) => void;
};

function halt(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

export type MiddleClickHandlers = {
  onMouseDown: (event: MouseEvent) => void;
  onAuxClick: (event: MouseEvent) => void;
};

/**
 * Middle-click a counter to type its new value instead of clicking it up or down one at a time —
 * every Playtest counter (card counter chips, life, poison, commander damage, floating mana)
 * uses this. `middleClick(...)` gives the props to spread onto the counter; render `prompt`
 * once, anywhere in the component.
 */
export function useNumberEntry(): {
  middleClick: (
    label: string,
    current: number,
    apply: (value: number) => void,
    allowNegative?: boolean,
  ) => MiddleClickHandlers;
  prompt: ReactNode;
} {
  const [entry, setEntry] = useState<Entry | null>(null);
  const close = useCallback(() => setEntry(null), []);

  function middleClick(
    label: string,
    current: number,
    apply: (value: number) => void,
    allowNegative = false,
  ): MiddleClickHandlers {
    return {
      onMouseDown: (event) => {
        // Every counter also sits on something that reacts to a mouse press (a draggable card, the
        // table's pan), so stop the press here whichever button it is.
        event.stopPropagation();
        if (event.button !== 1) return;
        // Middle-press would otherwise start the browser's autoscroll.
        event.preventDefault();
        setEntry({
          x: event.clientX,
          y: event.clientY,
          label,
          current,
          allowNegative,
          apply,
        });
      },
      onAuxClick: (event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        event.stopPropagation();
      },
    };
  }

  // Portaled: a counter can sit inside a tapped (rotated) or scaled card, which would otherwise
  // become the box's positioning frame and put it somewhere other than under the pointer. React
  // still bubbles a portal's events up to the counter that opened it, so the wrapper stops them —
  // otherwise clicking Go would also count as a left-click (+1) on the counter, and on its card.
  const stopAll = {
    onClick: halt,
    onMouseDown: halt,
    onContextMenu: halt,
    onKeyDown: halt,
    onDoubleClick: halt,
  };
  const prompt = entry
    ? createPortal(
        <div {...stopAll}>
          <NumberInputPrompt
            x={entry.x}
            y={entry.y}
            label={entry.label}
            initialValue={entry.current}
            allowNegative={entry.allowNegative}
            onSubmit={entry.apply}
            onClose={close}
          />
        </div>,
        document.body,
      )
    : null;

  return { middleClick, prompt };
}
