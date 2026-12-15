import { COLOR_NAMES, WUBRG, type Color } from '../../utils/colors'
import { ManaPip } from '../shared/ManaCost'

type Props = {
  totals: Partial<Record<Color, number>>
}

const CENTER = 50
const OUTER_RADIUS = 46
const INNER_RADIUS = 30

function point(radius: number, angle: number) {
  return `${CENTER + radius * Math.cos(angle)} ${CENTER + radius * Math.sin(angle)}`
}

/** One ring segment. A full circle can't be one SVG arc — its start and end are the same point,
 *  which draws nothing (why a mono-color deck's ring used to be missing) — so a segment of a
 *  full turn or more is drawn as two half-turns. */
function arcPath(startAngle: number, endAngle: number): string {
  if (endAngle - startAngle >= Math.PI * 2 - 1e-6) {
    const mid = startAngle + Math.PI
    return `${arcPath(startAngle, mid)} ${arcPath(mid, startAngle + Math.PI * 2)}`
  }
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0
  return `M ${point(OUTER_RADIUS, startAngle)} A ${OUTER_RADIUS} ${OUTER_RADIUS} 0 ${largeArc} 1 ${point(OUTER_RADIUS, endAngle)} L ${point(INNER_RADIUS, endAngle)} A ${INNER_RADIUS} ${INNER_RADIUS} 0 ${largeArc} 0 ${point(INNER_RADIUS, startAngle)} Z`
}

/** Colored mana symbols across the deck's casting costs: a ring, plus a legend with each color's
 *  symbol count and share. */
function ColorPieChart({ totals }: Props) {
  const entries = WUBRG.map((color) => [color, totals[color] ?? 0] as [Color, number]).filter(([, value]) => value > 0)
  const grandTotal = entries.reduce((sum, [, value]) => sum + value, 0)

  if (grandTotal === 0) {
    return <p className="search-status">No colored mana symbols yet.</p>
  }

  let cumulativeAngle = -Math.PI / 2

  return (
    <div className="color-breakdown">
      <svg viewBox="0 0 100 100" className="color-pie-chart" role="img" aria-label="Colored mana symbol distribution">
        {entries.map(([color, value]) => {
          const angle = (value / grandTotal) * Math.PI * 2
          const path = arcPath(cumulativeAngle, cumulativeAngle + angle)
          cumulativeAngle += angle
          return <path key={color} d={path} fill={`var(--color-${color.toLowerCase()})`} />
        })}
        <text x={CENTER} y={CENTER + 2} textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--text)">
          {Math.round(grandTotal)}
        </text>
        <text x={CENTER} y={CENTER + 15} textAnchor="middle" fontSize="9" fill="var(--text-dim)">
          symbols
        </text>
      </svg>
      <ul className="color-breakdown__legend">
        {entries.map(([color, value]) => (
          <li key={color}>
            <ManaPip symbol={color} />
            <span className="color-breakdown__name">{COLOR_NAMES[color]}</span>
            {/* Hybrid symbols count half to each color, so totals can land on a half — shown rounded. */}
            <span className="color-breakdown__count">{Math.round(value)}</span>
            <span className="color-breakdown__share">{Math.round((value / grandTotal) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default ColorPieChart
