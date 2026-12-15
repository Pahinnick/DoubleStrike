import { useMemo } from 'react'
import type { CastabilityResult } from '../../engine/castability'
import { parseManaCost, pipShapeKey } from '../../engine/manaCost'
import TurnPill from '../shared/TurnPill'
import ManaCost, { ManaPip } from '../shared/ManaCost'
import { CollapsibleHeading, useSectionCollapsed } from './collapsibleSection'

export type RampEntry = { name: string; quantity: number; manaCost: string; colors: string[] }

type Props = {
  entries: RampEntry[]
  castabilityIndex: Map<string, CastabilityResult>
}

/** The deck's mana rocks and dorks, earliest online first: what each costs, what it makes, and
 *  the turn you can expect to cast it. A table rather than the old stacked bars, which split every
 *  bar by each color a source could make and turned a five-color rock into a rainbow of slivers. */
function RampSources({ entries, castabilityIndex }: Props) {
  const rows = useMemo(
    () =>
      entries
        .map((entry) => ({
          ...entry,
          avgTurn: castabilityIndex.get(pipShapeKey(parseManaCost(entry.manaCost)))?.expectedTurn ?? null,
        }))
        .sort((a, b) => (a.avgTurn ?? Infinity) - (b.avgTurn ?? Infinity) || a.name.localeCompare(b.name)),
    [entries, castabilityIndex],
  )

  const [collapsed, toggleCollapsed] = useSectionCollapsed('ramp')

  if (rows.length === 0) return null

  const totalSources = rows.reduce((sum, row) => sum + row.quantity, 0)

  return (
    <div
      className={`ramp-sources${collapsed ? ' is-collapsed' : ''}`}
      title="Mana rocks and dorks — counted as extra mana sources in Avg Turn and the Mana Base suggestions above"
    >
      <CollapsibleHeading collapsed={collapsed} onToggle={toggleCollapsed}>
        Ramp <span className="ramp-sources__count">{totalSources} source{totalSources > 1 ? 's' : ''}</span>
      </CollapsibleHeading>
      {/* Same layout as the avg-turn table below: card, cost, what it makes, when it's online. */}
      {!collapsed && (
        <table className="stats-table ramp-table">
          <thead>
            <tr>
              <th>Card</th>
              <th>Cost</th>
              <th>Makes</th>
              <th>Turn</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
                const makes = row.colors.length > 0 ? row.colors : ['C']
              return (
                <tr key={row.name}>
                  <td className="stats-table__name">
                    {row.name}
                    {row.quantity > 1 && <span className="ramp-table__qty"> ×{row.quantity}</span>}
                  </td>
                  <td>{row.manaCost ? <ManaCost cost={row.manaCost} /> : '—'}</td>
                  <td>
                    <span className="mana-cost" title={`Makes ${makes.join(', ')}`}>
                      {makes.map((color) => (
                        <ManaPip key={color} symbol={color} />
                      ))}
                    </span>
                  </td>
                  <td>
                    <TurnPill avgTurn={row.avgTurn} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default RampSources
