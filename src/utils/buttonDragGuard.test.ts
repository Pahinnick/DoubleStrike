import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { installButtonDragGuard } from './buttonDragGuard'

describe('installButtonDragGuard', () => {
  beforeAll(() => installButtonDragGuard())
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="tile" draggable="true"><img id="art"><button id="plus"><span id="icon">+</span></button></div>
      <button id="result" draggable="true"><img id="resultArt"></button>
      <button><img id="commander"></button>`
  })

  /** Presses on one element, then starts a drag of another the way the browser does. */
  function drag(press: string, source: string) {
    const el = document.getElementById(source)!
    const started = vi.fn()
    el.addEventListener('dragstart', started)
    document.getElementById(press)!.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    const event = new Event('dragstart', { bubbles: true, cancelable: true })
    el.dispatchEvent(event)
    return { refused: event.defaultPrevented, started: started.mock.calls.length > 0 }
  }

  it('refuses a drag that began on a button inside the card', () => {
    expect(drag('plus', 'tile')).toEqual({ refused: true, started: false })
    expect(drag('icon', 'tile')).toEqual({ refused: true, started: false })
  })

  it('still drags from the rest of the card, including right after a button was used', () => {
    drag('plus', 'tile')
    expect(drag('art', 'tile')).toEqual({ refused: false, started: true })
  })

  it('refuses to drag a plain picture away, but not one on a draggable card', () => {
    expect(drag('commander', 'commander').refused).toBe(true)
    expect(drag('art', 'art').refused).toBe(false)
  })

  it('still drags a card that is itself a button', () => {
    expect(drag('resultArt', 'result')).toEqual({ refused: false, started: true })
  })
})
