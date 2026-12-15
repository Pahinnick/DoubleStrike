import { useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { BATTLEFIELD_SKINS, type BattlefieldSkin } from '../../hooks/useBattlefieldSkin'
import BattlefieldSkinLayer from './BattlefieldSkinLayer'
import { PAINTED_MAT_ART } from './paintedMatArt'
import './playmatGallery.css'

// Each preview is a real mat at table size (1080x720, the Playtest CANVAS), scaled down into its tile.
const MAT_W = 1080
const MAT_H = 720
const TILE_W = 264
const SCALE = TILE_W / MAT_W

// A few stand-in cards so the effects that react to cards (glows, circles, ripples) have something to show.
const SAMPLE_CARDS = [
  { x: 330, y: 470 },
  { x: 470, y: 470 },
  { x: 610, y: 470, tapped: true },
  { x: 760, y: 300 },
]
const CARD_W = 100
const CARD_H = 140
// Effects draw around cards, so their tiles zoom in on the stand-in cards; painted scenes show the whole mat.
const EFFECT_ZOOM = 1.6
const FOCUS = { x: 545, y: 410 }

type Props = {
  current: BattlefieldSkin
  parallax: number
  onPick: (skin: BattlefieldSkin) => void
  onClose: () => void
}

/** The playmat picker: every skin as a live preview tile, painted scenes first, then the effects. Hovering a
 *  painted scene leans its layers with the pointer, the way panning the table does. */
export default function PlaymatGallery({ current, parallax, onPick, onClose }: Props) {
  useEscapeToClose(onClose)
  const painted = BATTLEFIELD_SKINS.filter((s) => PAINTED_MAT_ART[s.id])
  const effects = BATTLEFIELD_SKINS.filter((s) => !PAINTED_MAT_ART[s.id])

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Playmats" onClick={onClose}>
      <div className="modal-content playmat-gallery" onClick={(event) => event.stopPropagation()}>
        <div className="playmat-gallery__header">
          <h2>Playmats</h2>
          <button type="button" className="playmat-gallery__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <h3>Painted scenes</h3>
        <div className="playmat-gallery__grid">
          {painted.map((s) => (
            <PlaymatTile key={s.id} skin={s.id} label={s.label} emoji={s.emoji} selected={s.id === current} parallax={parallax} onPick={onPick} />
          ))}
        </div>
        <h3>Effects</h3>
        <div className="playmat-gallery__grid">
          {effects.map((s) => (
            <PlaymatTile
              key={s.id}
              skin={s.id}
              label={s.label}
              emoji={s.emoji}
              selected={s.id === current}
              parallax={parallax}
              zoom={EFFECT_ZOOM}
              onPick={onPick}
            />
          ))}
        </div>
        <p className="playmat-gallery__hint">Hover a painted scene to see its depth — how strongly it shifts is the Parallax slider in Settings.</p>
      </div>
    </div>
  )
}

type TileProps = {
  skin: BattlefieldSkin
  label: string
  emoji: string
  selected: boolean
  parallax: number
  /** 1 shows the whole mat; more zooms in on the stand-in cards. */
  zoom?: number
  onPick: (skin: BattlefieldSkin) => void
}

function PlaymatTile({ skin, label, emoji, selected, parallax, zoom = 1, onPick }: TileProps) {
  // The pointer's place over the tile stands in for where the mat sits on screen: right of center leans the
  // layers as if the table were panned that way.
  const [offCenter, setOffCenter] = useState({ x: 0, y: 0 })
  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const u = (event.clientX - box.left) / box.width - 0.5
    const v = (event.clientY - box.top) / box.height - 0.5
    setOffCenter({ x: -u * MAT_W * 1.2, y: -v * MAT_H * 1.2 })
  }

  const tileH = MAT_H * SCALE
  const s = SCALE * zoom
  const stageTransform = zoom === 1 ? `scale(${s})` : `translate(${TILE_W / 2 - FOCUS.x * s}px, ${tileH / 2 - FOCUS.y * s}px) scale(${s})`

  return (
    <button
      type="button"
      className={`playmat-gallery__tile${selected ? ' is-selected' : ''}`}
      onClick={() => onPick(skin)}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setOffCenter({ x: 0, y: 0 })}
      aria-pressed={selected}
    >
      <div className="playmat-gallery__preview" style={{ width: TILE_W, height: tileH }}>
        <div className="playmat-gallery__stage" style={{ width: MAT_W, height: MAT_H, transform: stageTransform }}>
          <BattlefieldSkinLayer skin={skin} width={MAT_W} height={MAT_H} points={SAMPLE_CARDS} offCenter={offCenter} parallax={parallax} />
          {SAMPLE_CARDS.map((c, i) => (
            <div
              key={i}
              className="playmat-gallery__card"
              style={{ left: c.x - CARD_W / 2, top: c.y - CARD_H / 2, width: CARD_W, height: CARD_H, transform: c.tapped ? 'rotate(90deg)' : undefined }}
            />
          ))}
        </div>
      </div>
      <span className="playmat-gallery__label">
        <span aria-hidden="true">{emoji}</span> {label}
        {selected && <span className="playmat-gallery__current">In use</span>}
      </span>
    </button>
  )
}
