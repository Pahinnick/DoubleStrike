import type { CardSnapshot } from '../../storage/cardCache'
import { getSnapshotImage } from '../../storage/cardCache'

type Props = {
  /** "Play Booster", "Cube pack". */
  kind: string
  /** The set's or cube's name. */
  name: string
  cardCount: number
  /** The creature on the front. Without one (no list, or offline) the foil is plain. */
  creature: CardSnapshot | undefined
  tearing: boolean
}

/** A sealed pack: a crimped strip along the top that tears off, and the wrapper below it with a
 *  creature from the set or cube on the front, its illustrator credited. Drawn, not a scan of a
 *  real product's packaging. */
function PackWrapper({ kind, name, cardCount, creature, tearing }: Props) {
  const art = creature ? getSnapshotImage(creature)?.art_crop : undefined
  return (
    <span className={`pack-wrapper${tearing ? ' is-tearing' : ''}`}>
      <span className="pack-wrapper__strip" />
      <span className="pack-wrapper__body">
        {art && <img src={art} alt="" draggable={false} />}
        <span className="pack-wrapper__shade" />
        <span className="pack-wrapper__kind">{kind}</span>
        <span className="pack-wrapper__foot">
          <strong>{name}</strong>
          <span>{cardCount} cards</span>
          {creature && art && (
            <small>
              {creature.name.split(' // ')[0]}
              {creature.artist && (
                <>
                  <br />
                  Art: {creature.artist}
                </>
              )}
            </small>
          )}
          <span className="pack-wrapper__crimp" />
        </span>
      </span>
    </span>
  )
}

export default PackWrapper
