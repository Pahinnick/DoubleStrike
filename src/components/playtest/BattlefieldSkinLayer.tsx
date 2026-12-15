import type { CSSProperties } from 'react'
import type { BattlefieldSkin } from '../../hooks/useBattlefieldSkin'
import BattlefieldEmberAura from './BattlefieldEmberAura'
import BattlefieldLavaGround from './BattlefieldLavaGround'
import BattlefieldLeyLines from './BattlefieldLeyLines'
import BattlefieldNeonGlow from './BattlefieldNeonGlow'
import BattlefieldPaintedMat from './BattlefieldPaintedMat'
import BattlefieldRunicCircle from './BattlefieldRunicCircle'
import BattlefieldTriangleGrid from './BattlefieldTriangleGrid'
import { PAINTED_MAT_ART } from './paintedMatArt'

type Props = {
  skin: BattlefieldSkin
  width: number
  height: number
  /** Card centers on this mat, in mat pixels (what the glows and ripples react to). */
  points: { x: number; y: number; tapped?: boolean }[]
  /** Painted mats only: where the mat's center sits relative to the screen's center (drives the parallax lean). */
  offCenter?: { x: number; y: number }
  mana?: Partial<Record<string, number>>
  landMana?: Partial<Record<string, number>>
  turnStartKey?: string | null
  parallax?: number
  style?: CSSProperties
}

/** One playmat skin, drawn at a mat's size: the Playtest table renders one per seat, the playmat gallery one per
 *  preview tile. 'felt' (Off) draws nothing — the plain playmat shows through. */
export default function BattlefieldSkinLayer({ skin, width, height, points, offCenter = { x: 0, y: 0 }, mana, landMana, turnStartKey, parallax, style }: Props) {
  if (skin === 'triangles') return <BattlefieldTriangleGrid width={width} height={height} glowPoints={points} style={style} />
  if (skin === 'neonGlow') return <BattlefieldNeonGlow width={width} height={height} glowPoints={points} style={style} />
  if (skin === 'leyLines') return <BattlefieldLeyLines width={width} height={height} glowPoints={points} style={style} />
  if (skin === 'runicCircle') return <BattlefieldRunicCircle width={width} height={height} glowPoints={points} style={style} />
  if (skin === 'emberAura') {
    return (
      <>
        <BattlefieldLavaGround width={width} height={height} style={style} />
        <BattlefieldEmberAura width={width} height={height} glowPoints={points} style={style} />
      </>
    )
  }
  const paintedArt = PAINTED_MAT_ART[skin]
  if (paintedArt) {
    return (
      <BattlefieldPaintedMat
        art={paintedArt}
        width={width}
        height={height}
        offCenter={offCenter}
        points={points}
        mana={mana}
        landMana={landMana}
        turnStartKey={turnStartKey}
        parallax={parallax}
        style={style}
      />
    )
  }
  if (skin === 'prism') {
    return <div className="playtest__skin-fx playtest__skin-fx--prism" style={{ ...style, width, height }} aria-hidden="true" />
  }
  return null
}
