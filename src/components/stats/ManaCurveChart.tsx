import { sortManaStack } from '../../utils/colors'
import type { CurveBucket, CurveColorKey } from '../../engine/deckStats'

type Props = {
  buckets: CurveBucket[]
}

function colorFill(color: CurveColorKey): string {
  return `var(--color-${color.toLowerCase()})`
}

/** Nonland cards by mana value as stacked bars, each split by the colors its cards need. Plain
 *  flexbox, not a scaled SVG, so it fills the panel's width while the labels stay crisp text at a
 *  fixed size (the same reasoning as RampSources' old bars). Each bar is labelled with its count. */
function ManaCurveChart({ buckets }: Props) {
  const maxTotal = Math.max(1, ...buckets.map((b) => b.total))

  return (
    <div className="mana-curve" role="img" aria-label={`Mana curve: ${buckets.map((b) => `${b.total} at ${b.cmc === 7 ? '7+' : b.cmc}`).join(', ')}`}>
      {buckets.map((bucket) => (
        <div key={bucket.cmc} className="mana-curve__col">
          <span className={`mana-curve__count ${bucket.total === 0 ? 'is-empty' : ''}`}>{bucket.total}</span>
          <div className="mana-curve__track">
            <div className="mana-curve__bar" style={{ height: `${(bucket.total / maxTotal) * 100}%` }}>
              {sortManaStack(bucket.byColor).map(([color, count]) => (
                <div key={color} style={{ flexGrow: count, backgroundColor: colorFill(color) }} />
              ))}
            </div>
          </div>
          <span className="mana-curve__label">{bucket.cmc === 7 ? '7+' : bucket.cmc}</span>
        </div>
      ))}
    </div>
  )
}

export default ManaCurveChart
