import { costSymbols } from '../../utils/manaDisplay'
import './manaPip.css'

const PIP_COLORS = ['W', 'U', 'B', 'R', 'G'] as const

/** One mana symbol: a colored dot for a colored symbol (split diagonally for a two-color hybrid),
 *  or a grey dot with its text for generic, X and colorless costs. Sized by its container's
 *  font-size (1.1em), so it fits whatever text it sits beside. */
export function ManaPip({ symbol }: { symbol: string }) {
  const colors = PIP_COLORS.filter((c) => symbol.includes(c))
  if (colors.length === 0) return <span className="mana-pip mana-pip--generic">{symbol}</span>
  if (colors.length === 1) return <span className={`mana-pip mana-pip--${colors[0].toLowerCase()}`} title={`{${symbol}}`} />
  const [first, second] = colors
  return (
    <span
      className="mana-pip"
      title={`{${symbol}}`}
      style={{ background: `linear-gradient(135deg, var(--color-${first.toLowerCase()}) 50%, var(--color-${second.toLowerCase()}) 50%)` }}
    />
  )
}

/** A whole mana cost as a row of pips, e.g. '{1}{R}{R}'. Renders nothing for no cost. */
function ManaCost({ cost, className }: { cost: string | undefined; className?: string }) {
  const symbols = costSymbols(cost)
  if (symbols.length === 0) return null
  return (
    <span className={`mana-cost ${className ?? ''}`} aria-label={`Mana cost ${symbols.join(' ')}`}>
      {symbols.map((symbol, i) => (
        <ManaPip key={i} symbol={symbol} />
      ))}
    </span>
  )
}

export default ManaCost
