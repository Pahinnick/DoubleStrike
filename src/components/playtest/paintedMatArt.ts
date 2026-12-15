import type { BattlefieldSkin } from '../../hooks/useBattlefieldSkin'
import twilightBack from '../../assets/playmats/twilight-valley/back.webp'
import twilightMiddle from '../../assets/playmats/twilight-valley/middle.webp'
import twilightFront from '../../assets/playmats/twilight-valley/front.webp'
import twilightFernsLeft from '../../assets/playmats/twilight-valley/ferns-left.webm'
import twilightFernsRight from '../../assets/playmats/twilight-valley/ferns-right.webm'
import skyIslandsBack from '../../assets/playmats/sky-islands/back.webp'
import skyIslandsFar from '../../assets/playmats/sky-islands/far.webp'
import skyIslandsMiddle from '../../assets/playmats/sky-islands/middle.webp'
import skyIslandsFront from '../../assets/playmats/sky-islands/front.webp'
import jungleLoop from '../../assets/playmats/jungle/loop.webm'
import junglePoster from '../../assets/playmats/jungle/poster.webp'
import crystalWaterfallLoop from '../../assets/playmats/crystal-waterfall/loop.webm'
import crystalWaterfallPoster from '../../assets/playmats/crystal-waterfall/poster.webp'
import mistyRidgesBack from '../../assets/playmats/misty-ridges/back.webp'
import mistyRidgesFar from '../../assets/playmats/misty-ridges/far.webp'
import mistyRidgesMiddle from '../../assets/playmats/misty-ridges/middle.webp'
import mistyRidgesFront from '../../assets/playmats/misty-ridges/front.webp'
import ringedMoonStill from '../../assets/playmats/ringed-moon/still.webp'
import castleValleyBack from '../../assets/playmats/castle-valley/back.webp'
import castleValleyFar from '../../assets/playmats/castle-valley/far.webp'
import castleValleyMiddle from '../../assets/playmats/castle-valley/middle.webp'
import castleValleyFront from '../../assets/playmats/castle-valley/front.webp'
import glacierBack from '../../assets/playmats/glacier/back.webp'
import glacierFar from '../../assets/playmats/glacier/far.webp'
import glacierMiddle from '../../assets/playmats/glacier/middle.webp'
import glacierFront from '../../assets/playmats/glacier/front.webp'
import towerHillsBack from '../../assets/playmats/tower-hills/back.webp'
import towerHillsFar from '../../assets/playmats/tower-hills/far.webp'
import towerHillsMiddle from '../../assets/playmats/tower-hills/middle.webp'
import towerHillsFront from '../../assets/playmats/tower-hills/front.webp'
import aridMesaBack from '../../assets/playmats/arid-mesa/back.webp'
import aridMesaFar from '../../assets/playmats/arid-mesa/far.webp'
import aridMesaDust from '../../assets/playmats/arid-mesa/dust.webp'
import aridMesaMiddle from '../../assets/playmats/arid-mesa/middle.webp'
import aridMesaFront from '../../assets/playmats/arid-mesa/front.webp'
import steamVentsLoop from '../../assets/playmats/steam-vents/loop.webm'
import steamVentsPoster from '../../assets/playmats/steam-vents/poster.webp'
import crystalCaveLoop from '../../assets/playmats/crystal-cave/loop.webm'
import crystalCavePoster from '../../assets/playmats/crystal-cave/poster.webp'
import koiLoop from '../../assets/playmats/koi-pond/loop.webm'
import koiPoster from '../../assets/playmats/koi-pond/poster.webp'

/** A painted playmat skin — see BattlefieldPaintedMat. Either three still layers, back to front,
 *  that slide against each other as the table pans, one looping video (no parallax; the
 *  motion is in the video), or one still painting. `reacts` is how it answers the game: 'glow' lights the scene in mana
 *  colors, 'ripple' sends waves across the water where cards land, 'none' leaves the art alone. */
export type PaintedMatArt = (
  | {
      kind: 'layers'
      back: string
      /** An extra depth between back and middle (e.g. a desert floor), leaning between the two. */
      far?: string
      middle: string
      front: string
      foliage?: FoliageClip[]
      /** A tiling dust texture: gusts of it blow across the ground, behind the front layer. */
      dust?: string
      /** Real painting around the mat, as a share of its width/height on every side (outpainted art): the layers are
       *  drawn at true size with this margin past the mat's edges, so the whole painting shows at rest and a lean
       *  slides in painted scenery. Left out, the layers are scaled up instead to make room for the lean. */
      margin?: number
    }
  | { kind: 'video'; video: string; poster: string }
  /** One still painting, no parallax and no motion: for scenes that neither cut into layers nor animate well. */
  | { kind: 'still'; image: string }
) & {
  reacts: 'glow' | 'ripple' | 'none'
  /** How far the mat is dimmed so cards stand out on it (CSS brightness); 0.78 when left out. */
  dim?: number
}

/** A looping see-through video laid over part of the foreground layer, e.g. plants swaying.
 *  Its box is in fractions of the art (0–1), so it stays aligned with the still layer under it;
 *  at rest it matches that layer, so before it plays nothing looks different. */
export type FoliageClip = { video: string; x: number; y: number; w: number; h: number }

// The fern corners of Twilight Valley, cut from 2496×1664 art at (0, 1104) and (1664, 1104), 832×560 each.
const FERN_BOX = { y: 1104 / 1664, w: 832 / 2496, h: 560 / 1664 }

export const TWILIGHT_VALLEY: PaintedMatArt = {
  kind: 'layers',
  back: twilightBack,
  middle: twilightMiddle,
  front: twilightFront,
  foliage: [
    { video: twilightFernsLeft, x: 0, ...FERN_BOX },
    { video: twilightFernsRight, x: 1664 / 2496, ...FERN_BOX },
  ],
  reacts: 'glow',
  // the art was brightened (one shared levels curve + gamma 0.72 over all three layers), and is dimmed less
  dim: 0.9,
}
export const KOI_POND: PaintedMatArt = { kind: 'video', video: koiLoop, poster: koiPoster, reacts: 'ripple' }

// Arid Mesa: Raymond Swanland's Arid Mesa card art (Zendikar), used under Wizards of the Coast's Fan Content
// Policy. Cropped to 3:2, redrawn at high resolution, color-matched to the card, birds painted out. Four depths (sky and
// distant spires, desert floor, the two great towers, the thorns) and gusts of dust blowing across the ground.
export const ARID_MESA: PaintedMatArt = {
  kind: 'layers',
  back: aridMesaBack,
  far: aridMesaFar,
  middle: aridMesaMiddle,
  front: aridMesaFront,
  dust: aridMesaDust,
  reacts: 'none',
  dim: 0.9,
}
// Steam Vents: Piotr Dura's Steam Vents card art (Unfinity), used under Wizards of the Coast's Fan Content Policy.
// Cropped to 3:2 above the rules box and redrawn at high resolution. Only the steam moves: Wan 2.2 steam, steadied and
// shown only inside the painted plumes, so it fades at their painted height and the land, lava and ship stay as painted.
export const STEAM_VENTS: PaintedMatArt = { kind: 'video', video: steamVentsLoop, poster: steamVentsPoster, reacts: 'none' }
// Jungle Ruins is a video now (made in Playmat Studio): as parallax layers it never looked right.
export const JUNGLE_RUINS: PaintedMatArt = { kind: 'video', video: jungleLoop, poster: junglePoster, reacts: 'none', dim: 0.9 }
// Crystal Waterfall: original art, made in Playmat Studio. Only the frosted plants and drifting motes move.
export const CRYSTAL_WATERFALL: PaintedMatArt = { kind: 'video', video: crystalWaterfallLoop, poster: crystalWaterfallPoster, reacts: 'none', dim: 0.9 }
// Crystal Cave: original art (Qwen Image), animated by Wan 2.2 as two chained forward clips, steadied against the
// camera's slow zoom, the last 40 frames cross-faded into the first (121-frame loop at 16 fps). The AI frames show only
// in the waterfall, its spray and the lake; the walls and crystals are the still first frame, since the AI slowly
// redrew them (it read as a zoom that snapped back at the loop).
export const CRYSTAL_CAVE: PaintedMatArt = { kind: 'video', video: crystalCaveLoop, poster: crystalCavePoster, reacts: 'none', dim: 0.9 }

// The layered scenes: original art (Qwen Image) composed for depth, cut into back/far/middle/front automatically
// from a MoGe-2 depth map and sky mask (scripts/playmat/cutdepth.py), with no repainting: behind nearer things each
// layer is grown from its own pixels and whatever lies behind it.
export const SKY_ISLANDS: PaintedMatArt = { kind: 'layers', back: skyIslandsBack, far: skyIslandsFar, middle: skyIslandsMiddle, front: skyIslandsFront,
  margin: 0.12, reacts: 'none', dim: 0.9 }
export const MISTY_RIDGES: PaintedMatArt = { kind: 'layers', back: mistyRidgesBack, far: mistyRidgesFar, middle: mistyRidgesMiddle, front: mistyRidgesFront,
  margin: 0.12, reacts: 'none', dim: 0.9 }
// Ringed Moon is the original painting held still: its parallax cut showed rough patches behind the crater, and Wan
// gave it no motion.
export const RINGED_MOON: PaintedMatArt = { kind: 'still', image: ringedMoonStill, reacts: 'none', dim: 0.9 }
export const CASTLE_VALLEY: PaintedMatArt = { kind: 'layers', back: castleValleyBack, far: castleValleyFar, middle: castleValleyMiddle, front: castleValleyFront,
  margin: 0.12, reacts: 'none', dim: 0.9 }
export const GLACIER: PaintedMatArt = { kind: 'layers', back: glacierBack, far: glacierFar, middle: glacierMiddle, front: glacierFront,
  margin: 0.12, reacts: 'none', dim: 0.9 }
export const TOWER_HILLS: PaintedMatArt = { kind: 'layers', back: towerHillsBack, far: towerHillsFar, middle: towerHillsMiddle, front: towerHillsFront,
  margin: 0.12, reacts: 'none', dim: 0.9 }

/** The battlefield skins drawn as painted mats, by skin id. */
export const PAINTED_MAT_ART: Partial<Record<BattlefieldSkin, PaintedMatArt>> = {
  twilightValley: TWILIGHT_VALLEY,
  koiPond: KOI_POND,
  aridMesa: ARID_MESA,
  steamVents: STEAM_VENTS,
  crystalCave: CRYSTAL_CAVE,
  skyIslands: SKY_ISLANDS,
  jungleRuins: JUNGLE_RUINS,
  crystalWaterfall: CRYSTAL_WATERFALL,
  mistyRidges: MISTY_RIDGES,
  ringedMoon: RINGED_MOON,
  castleValley: CASTLE_VALLEY,
  glacier: GLACIER,
  towerHills: TOWER_HILLS,
}
