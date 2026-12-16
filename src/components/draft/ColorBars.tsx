import { COLOR_NAMES, WUBRG, type Color } from '../../utils/colors'

/** How many cards are in each colour, as bars. A gold card counts once for each of its colours. */
function ColorBars({ counts }: { counts: Record<Color, number> }) {
  const colors = WUBRG.filter((color) => counts[color] > 0)
  const most = Math.max(1, ...colors.map((color) => counts[color]))
  if (colors.length === 0) return <p className="draft-dim">No colored cards yet.</p>
  return (
    <div className="draft-colors">
      {colors.map((color) => (
        <div key={color} className="draft-colors__row">
          <span>{COLOR_NAMES[color]}</span>
          <span className="draft-colors__track">
            <span style={{ width: `${(counts[color] / most) * 100}%`, backgroundColor: `var(--color-${color.toLowerCase()})` }} />
          </span>
          <span>{counts[color]}</span>
        </div>
      ))}
    </div>
  )
}

export default ColorBars
