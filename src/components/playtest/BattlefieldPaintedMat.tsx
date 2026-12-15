import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { colorSig, colorsThatRose, GLOW_COLORS, GLOW_RGB, pointSig, pointsThatLanded, type GlowColor } from './paintedMatGlow'
import type { PaintedMatArt } from './paintedMatArt'
import PondRipples from './PondRipples'
import { LAYER_DEPTH, MAX_LEAN, parallaxLean } from './parallaxLean'

// A painted playmat cut into depth layers (sky, middle distance, foreground), each a full-size
// image with transparency where the layers behind show through. The art was generated locally
// with Qwen Image 2.1 and split into layers by editing each plane out in turn — see
// docs/painted-playmats.md for how to make another one.
//
// Parallax: the foreground stays fixed to the table like the cards on it; the layers behind it
// lean toward the middle of the screen as the table is panned away from it, the sky most. That
// relative slide is what reads as depth. Nothing moves unless the camera does.
//
// Glows: adding mana of a color, or playing a land that makes it, washes that color's light
// across the valley once (about 2 seconds); your own turn starting brightens the horizon. Each
// is a one-shot CSS fade keyed by a counter, so nothing keeps running between them.
//
// Ripples (water mats): a card put down somewhere new sends waves out across the water from
// under it, bending what's under the surface (see PondRipples).
//
// Video mats (Koi Pond) play one looping video made locally with Wan 2.2 instead of the still
// layers — no parallax there, the motion is in the video. It pauses while the window is hidden,
// and with reduced motion on it shows its still poster frame instead of playing.
//
// Foliage (Twilight Valley's ferns): small looping see-through videos over the foreground layer,
// moving with it. Same pause / reduced-motion rules; until one plays, the still ferns show.

// How far each layer leans (closer moves more: back stays with the cards, front most, the rest evenly between): see parallaxLean.ts.
const DEPTH = LAYER_DEPTH
// Ripples kept in the DOM; older ones have long finished fading by the time they drop off.
const MAX_RIPPLES = 8
// More cards than this arriving in one update don't ripple (see below).
const MAX_LANDED_AT_ONCE = 2

type Props = {
  art: PaintedMatArt
  width: number
  height: number
  /** Where this mat's center sits on screen, relative to the screen's center, in mat pixels
   *  (screen pixels divided by zoom). */
  offCenter: { x: number; y: number }
  /** Card centers on this mat, in mat pixels: a ripple mat rings the water where one lands. */
  points?: { x: number; y: number }[]
  /** This seat's floating mana: a color whose count goes up glows. */
  mana?: Partial<Record<string, number>>
  /** Per color, how many of this seat's lands can make it: a land played glows its colors. */
  landMana?: Partial<Record<string, number>>
  /** Changes to a new non-null value when this seat's turn starts. */
  turnStartKey?: string | null
  /** Parallax strength (the player's setting, a multiple of the default lean); 0 keeps the layers flat. */
  parallax?: number
  style?: CSSProperties
}

export default function BattlefieldPaintedMat({ art, width, height, offCenter, points = [], mana, landMana, turnStartKey = null, parallax = 1, style }: Props) {
  // Same derived-state pattern as the glows below: cards already out when the mat mounts
  // don't ripple, only ones put down after.
  const placed = pointSig(points)
  const [prevPlaced, setPrevPlaced] = useState(placed)
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([])
  if (placed !== prevPlaced) {
    // More than a couple at once is a resumed save, an undo or a board reset, not a card being
    // played — that stays quiet rather than setting off a burst of rings.
    const arrived = art.reacts === 'ripple' ? pointsThatLanded(prevPlaced, placed) : []
    const landed = arrived.length <= MAX_LANDED_AT_ONCE ? arrived : []
    setPrevPlaced(placed)
    if (landed.length > 0) {
      setRipples((rs) => {
        const next = rs[rs.length - 1]?.id ?? 0
        return [...rs, ...landed.map((p, i) => ({ id: next + 1 + i, ...p }))].slice(-MAX_RIPPLES)
      })
    }
  }
  // Derived during render from prop changes, so mounting with mana already floating (or lands
  // already out) lights nothing. Mana and lands are compared separately so one emptying can't
  // hide the other going up.
  const sig = `${colorSig(mana)}|${colorSig(landMana)}`
  const [prevSig, setPrevSig] = useState(sig)
  const [prevTurnKey, setPrevTurnKey] = useState(turnStartKey)
  const [glows, setGlows] = useState<Record<GlowColor, number>>({ W: 0, U: 0, B: 0, R: 0, G: 0 })
  const [turnGlows, setTurnGlows] = useState(0)
  if (sig !== prevSig) {
    const [prevMana, prevLands] = prevSig.split('|')
    const [nextMana, nextLands] = sig.split('|')
    const lit = [...new Set([...colorsThatRose(prevMana, nextMana), ...colorsThatRose(prevLands, nextLands)])]
    setPrevSig(sig)
    if (lit.length > 0 && art.reacts === 'glow') setGlows((g) => ({ ...g, ...Object.fromEntries(lit.map((c) => [c, g[c] + 1])) }))
  }
  if (turnStartKey !== prevTurnKey) {
    setPrevTurnKey(turnStartKey)
    if (turnStartKey !== null && art.reacts === 'glow') setTurnGlows((n) => n + 1)
  }
  // Stronger parallax leans further, so the layers need a wider bleed to never show an edge. Outpainted art has its
  // own painted margin (as wide as the strongest lean), drawn at true size instead.
  const margin = art.kind === 'layers' ? art.margin : undefined
  const bleedX = width * (margin ?? MAX_LEAN * parallax)
  const bleedY = height * (margin ?? MAX_LEAN * parallax)
  const leanOf = (depth: number) => parallaxLean(offCenter, { width, height }, parallax, depth)
  const lean = (depth: number) => {
    const { x, y } = leanOf(depth)
    return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
  }
  const videoRef = useRef<HTMLVideoElement>(null)
  const matRef = useRef<HTMLDivElement>(null)
  // Every video in the mat (the video mat's loop, or foliage clips) plays only while the window
  // is showing, and not at all with reduced motion on.
  useEffect(() => {
    const videos = [...(matRef.current?.querySelectorAll('video') ?? [])]
    if (videos.length === 0) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const sync = () => {
      for (const v of videos) {
        if (document.hidden) v.pause()
        else v.play().catch(() => {})
      }
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [art])
  // overrides the stylesheet's default dimming for mats that set their own
  const dimStyle = art.dim !== undefined ? { filter: `brightness(${art.dim}) saturate(0.9)` } : {}
  if (art.kind === 'still') {
    return (
      <div ref={matRef} className="playtest__painted-mat" style={{ ...style, width, height, ...dimStyle }} aria-hidden="true">
        <img className="playtest__painted-mat-video" src={art.image} alt="" draggable={false} />
      </div>
    )
  }
  if (art.kind === 'video') {
    return (
      <div ref={matRef} className="playtest__painted-mat" style={{ ...style, width, height, ...dimStyle }} aria-hidden="true">
        <video ref={videoRef} className="playtest__painted-mat-video" src={art.video} poster={art.poster} muted loop playsInline preload="auto" />
        {art.reacts === 'ripple' && (
          <PondRipples source={{ video: videoRef }} width={width} height={height} bleed={{ x: 0, y: 0 }} leanBack={{ x: 0, y: 0 }} leanMiddle={{ x: 0, y: 0 }} ripples={ripples} />
        )}
      </div>
    )
  }
  const layered = art
  return (
    <div ref={matRef} className="playtest__painted-mat" style={{ ...style, width, height, ...dimStyle }} aria-hidden="true">
      {(['back', 'far', 'middle', 'front'] as const).map((layer) => [
        layer === 'front' && layered.dust && (
          // Gusts of dust blowing across the ground, behind the foreground; two sheets on different timings.
          <div key="dust" className="playtest__painted-mat-dust" style={{ transform: lean((DEPTH.middle + DEPTH.front) / 2) }}>
            <div className="playtest__painted-mat-dust-sheet" style={{ backgroundImage: `url(${layered.dust})` }} />
            <div className="playtest__painted-mat-dust-sheet is-second" style={{ backgroundImage: `url(${layered.dust})` }} />
          </div>
        ),
        layer === 'front' && art.reacts === 'ripple' && (
          <PondRipples
            key="ripples"
            source={{ back: layered.back, middle: layered.middle }}
            width={width}
            height={height}
            bleed={{ x: bleedX, y: bleedY }}
            leanBack={leanOf(DEPTH.back)}
            leanMiddle={leanOf(DEPTH.middle)}
            ripples={ripples}
          />
        ),
        layered[layer] !== undefined && (
        <div
          key={layer}
          className={`playtest__painted-mat-layer playtest__painted-mat-layer--${layer}`}
          style={{
            backgroundImage: `url(${layered[layer]})`,
            inset: `${-bleedY}px ${-bleedX}px`,
            backgroundSize: margin !== undefined ? '100% 100%' : undefined,
            transform: lean(DEPTH[layer]),
          }}
        >
          {/* Glows sit on the middle layer (the valley), so the foreground stays dark in front of them. */}
          {layer === 'middle' && (
            <>
              {turnGlows > 0 && <div key={`turn-${turnGlows}`} className="playtest__painted-mat-glow is-turn" />}
              {GLOW_COLORS.map((c) =>
                glows[c] > 0 ? (
                  <div key={`${c}-${glows[c]}`} className="playtest__painted-mat-glow" style={{ '--glow-rgb': GLOW_RGB[c] } as CSSProperties} />
                ) : null,
              )}
            </>
          )}
          {layer === 'front' &&
            layered.foliage?.map((clip) => (
              <video
                key={clip.video}
                className="playtest__painted-mat-foliage"
                src={clip.video}
                style={{ left: `${clip.x * 100}%`, top: `${clip.y * 100}%`, width: `${clip.w * 100}%`, height: `${clip.h * 100}%` }}
                muted
                loop
                playsInline
                preload="auto"
              />
            ))}
        </div>
        ),
      ])}
    </div>
  )
}
