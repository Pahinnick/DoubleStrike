import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { useCardSnapshots } from '../../hooks/useCardSnapshots'
import { useDeck } from '../../state/DeckContext'
import { buildWallpaperArts, shuffled, type WallpaperArt } from './wallpaperArts'
import './playtestIdle.css'

const ART_INTERVAL_MS = 14_000

type Props = {
  onResume: () => void
}

/** What the dedicated Playtest window shows after "Exit Playtest" instead of closing: full-window
 *  art from the open deck, commander first. It leans with the cursor, and a click moves on to the
 *  next piece. */
function PlaytestIdle({ onResume }: Props) {
  const { deck } = useDeck()
  const rootRef = useRef<HTMLDivElement>(null)

  // Shuffled once per deck, not on every render or card-data refresh, so the running order holds.
  const order = useMemo(
    () => [...deck.cards.filter((c) => c.isCommander), ...shuffled(deck.cards.filter((c) => !c.isCommander))],
    [deck.cards],
  )
  const ids = useMemo(() => [...new Set(order.map((c) => c.scryfallId))], [order])
  const [snapshots] = useCardSnapshots(ids)
  const arts = useMemo(() => buildWallpaperArts(order, snapshots), [order, snapshots])

  // The last two pieces shown: the newest fades in over the one before it.
  const [layers, setLayers] = useState<WallpaperArt[]>([])
  const current = layers[layers.length - 1]
  const nextIndexRef = useRef(0)
  const loadTokenRef = useRef(0)

  // Loads a piece fully before showing it, and skips any that fail, so a slow or missing image
  // never leaves a blank window.
  const showNext = useCallback(() => {
    const token = ++loadTokenRef.current
    const tryLoad = (attemptsLeft: number) => {
      if (attemptsLeft <= 0 || arts.length === 0) return
      const art = arts[nextIndexRef.current % arts.length]
      nextIndexRef.current += 1
      const image = new Image()
      image.onload = () => {
        if (loadTokenRef.current !== token) return
        setLayers((prev) => (prev[prev.length - 1]?.id === art.id ? prev : [...prev.slice(-1), art]))
      }
      image.onerror = () => {
        if (loadTokenRef.current === token) tryLoad(attemptsLeft - 1)
      }
      image.src = art.url
    }
    tryLoad(Math.min(arts.length, 5))
  }, [arts])

  useEffect(() => {
    nextIndexRef.current = 0
    showNext()
    return () => {
      loadTokenRef.current += 1
    }
  }, [showNext])

  // Restarted whenever the piece changes, so one picked by a click gets its full time too.
  const currentId = current?.id
  useEffect(() => {
    if (arts.length < 2) return
    const timer = setInterval(showNext, ART_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [arts.length, showNext, currentId])

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const root = rootRef.current
    if (!root) return
    root.style.setProperty('--lean-x', (event.clientX / window.innerWidth - 0.5).toFixed(3))
    root.style.setProperty('--lean-y', (event.clientY / window.innerHeight - 0.5).toFixed(3))
  }

  return (
    <div ref={rootRef} className="playtest-idle" onPointerMove={handlePointerMove}>
      <div className="playtest-idle__art" aria-hidden="true">
        {layers.map((art) => (
          <div key={art.id} className="playtest-idle__layer">
            <img src={art.url} alt="" draggable={false} />
          </div>
        ))}
      </div>
      {arts.length > 1 && <button type="button" className="playtest-idle__next" aria-label="Next art" onClick={showNext} />}
      <div className="playtest-idle__bar">
        <div className="playtest-idle__caption">
          <strong>{current?.name ?? deck.name}</strong>
          {current?.artist && <span>Art by {current.artist}</span>}
        </div>
        <button type="button" className="playtest-idle__resume" onClick={onResume}>
          Back to Playtest
        </button>
      </div>
    </div>
  )
}

export default PlaytestIdle
