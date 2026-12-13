import type { CSSProperties, ReactNode, SyntheticEvent } from 'react'
import type { ChipInfo } from '../../utils/cardChip'
import { colorStripeBackground } from '../../utils/colors'
import { ManaPip } from './ManaCost'
import './artChip.css'

type Props = {
  info: ChipInfo
  name: string
  /** The art crop, ideally — the chip is built around it. */
  src: string
  /** Landscape instead of the card's own portrait shape. */
  wide?: boolean
  /** Scale text with the surrounding tile (a size container) — see .art-chip--fluid. */
  fluid?: boolean
  /** Changing this remounts the image (an image-retry counter, say). */
  imgKey?: number | string
  onImgError?: (event: SyntheticEvent<HTMLImageElement>) => void
  /** Drawn over the art, under the cost and name (a foil shine). */
  children?: ReactNode
  /** Stacked under the mana cost in the top-left corner (the deck grid's average-turn pill). */
  belowCost?: ReactNode
}

/** A card drawn as an "art chip": the art crop in a frame tinted by the card's colors, its mana
 *  cost in the top-left corner, and its name, type and power/toughness along the bottom. Used
 *  wherever Settings asks for chips — the Playtest battlefield and hand, the deck grid and search. */
function ArtChip({ info, name, src, wide, fluid, imgKey, onImgError, children, belowCost }: Props) {
  return (
    <span className={`art-chip ${wide ? 'art-chip--wide' : ''} ${fluid ? 'art-chip--fluid' : ''}`} style={{ '--chip-frame': colorStripeBackground(info.frame) } as CSSProperties}>
      <span className="art-chip__art">
        <img key={imgKey} src={src} alt={name} draggable={false} onError={onImgError} />
        {children}
      </span>
      {(info.cost.length > 0 || belowCost) && (
        <span className="art-chip__corner">
          {info.cost.length > 0 && (
            <span className="art-chip__cost" aria-label={`Mana cost ${info.cost.join(' ')}`}>
              {info.cost.map((symbol, i) => (
                <ManaPip key={i} symbol={symbol} />
              ))}
            </span>
          )}
          {belowCost}
        </span>
      )}
      <span className="art-chip__bar">
        <span className="art-chip__name">{name}</span>
        <span className="art-chip__bottom">
          <span className="art-chip__type">{info.typeWord}</span>
          {info.pt && (
            <span className="art-chip__pt" aria-label={`${info.pt.power}/${info.pt.toughness}`}>
              <span>{info.pt.power}</span>
              <span>{info.pt.toughness}</span>
            </span>
          )}
        </span>
      </span>
    </span>
  )
}

export default ArtChip
