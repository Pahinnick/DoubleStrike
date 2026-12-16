import { useMemo } from 'react'
import { parseDraftCardKey } from '../../draft/draftCard'
import { computeManaCurve } from '../../engine/deckStats'
import type { DraftCardArt } from '../../hooks/useDraftCardArt'
import type { CardSnapshot } from '../../storage/cardCache'
import { useHoverPreviewContext } from '../shared/HoverPreviewContext'
import ManaCost from '../shared/ManaCost'
import ManaCurveChart from '../stats/ManaCurveChart'
import ColorBars from './ColorBars'
import { countColors, isLand, swatchOf } from './draftCards'
import { DraftGroup, DraftPane } from './DraftShell'

type Props = {
  /** Every pick so far, in the order they were made. */
  pool: string[]
  totalPicks: number
  art: DraftCardArt
}

const CENTER = { x: 0.5, y: 0.5 }

/** One pick in the list. Hovering it shows the whole card beside the list, level with the row. */
function PoolRow({ snapshot, foil }: { snapshot: CardSnapshot | undefined; foil: boolean }) {
  const { setHover, setHoverElement } = useHoverPreviewContext()
  const show = (row: Element) => {
    if (!snapshot) return
    const rect = row.getBoundingClientRect()
    setHoverElement(row)
    setHover({
      card: snapshot,
      face: 'front',
      point: { x: rect.left, y: rect.top + rect.height / 2 },
      pinLeft: true,
      ...(foil ? { foil: 'classic' as const, foilPoint: CENTER } : {}),
    })
  }
  const hide = () => {
    setHoverElement(null)
    setHover(null)
  }
  return (
    <li
      className="draft-row pool-row"
      tabIndex={0}
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={hide}
      onFocus={(event) => show(event.currentTarget)}
      onBlur={hide}
    >
      <span className="draft-row__bar" style={{ backgroundColor: snapshot ? swatchOf(snapshot) : undefined }} aria-hidden="true" />
      <span className="draft-row__name">
        {snapshot?.name ?? 'Loading…'}
        {foil && <small> foil</small>}
      </span>
      <ManaCost cost={snapshot?.mana_cost} />
    </li>
  )
}

/** What you've drafted: curve, colours, and the pool as one plain list, newest pick first. */
function PicksPanel({ pool, totalPicks, art }: Props) {
  const cards = useMemo(
    () =>
      pool
        .map((key, index) => {
          const { scryfallId, foil } = parseDraftCardKey(key)
          return { id: `${key}-${index}`, snapshot: art.snapshotFor(scryfallId), foil }
        })
        .reverse(),
    [pool, art],
  )
  const spells = cards.filter((c): c is typeof c & { snapshot: CardSnapshot } => c.snapshot !== undefined && !isLand(c.snapshot))
  const curve = computeManaCurve(spells.map(({ snapshot }) => ({ manaCost: snapshot.mana_cost, cmc: snapshot.cmc, quantity: 1 })))
  const average = spells.length > 0 ? spells.reduce((sum, { snapshot }) => sum + snapshot.cmc, 0) / spells.length : 0
  const colors = countColors(cards.map(({ snapshot }) => ({ card: snapshot, quantity: 1 })))

  return (
    <DraftPane label="Your picks" side="right">
      <div className="draft-pane__head">
        <h2>Your picks</h2>
        <span className="draft-pill">
          {pool.length} of {totalPicks}
        </span>
      </div>
      <DraftGroup id="curve" title="Mana curve" count={`${average.toFixed(1)} average`}>
        <div className="draft-curve-chart">
          <ManaCurveChart buckets={curve} />
        </div>
      </DraftGroup>
      <DraftGroup id="colors" title="Colors" count={Object.values(colors).filter((n) => n > 0).length}>
        <ColorBars counts={colors} />
      </DraftGroup>
      <DraftGroup id="pool" title="Pool" count={pool.length}>
        {cards.length === 0 ? (
          <p className="draft-dim">Your first pick goes here.</p>
        ) : (
          <ul className="draft-list">
            {cards.map(({ id, snapshot, foil }) => (
              <PoolRow key={id} snapshot={snapshot} foil={foil} />
            ))}
          </ul>
        )}
      </DraftGroup>
    </DraftPane>
  )
}

export default PicksPanel
