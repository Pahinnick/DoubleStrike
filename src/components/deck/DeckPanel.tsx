import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { getCachedCard } from '../../api/scryfall'
import CardSizeToggle from '../shared/CardSizeToggle'
import { useCategoryRecommendationsContext } from '../shared/CategoryRecommendationsContext'
import { useCommanderRecommendationsContext } from '../shared/CommanderRecommendationsContext'
import { COMMANDERS_LABEL, groupByCategory, groupByType, TOKEN_CARDS_LABEL, type DeckCardEntry } from '../../engine/deckGrouping'
import { lookupGameChanger } from '../../engine/gameChangers'
import { computeDeckLegality } from '../../engine/legality'
import { isLandCard } from '../../engine/cardTypes'
import { useCardSnapshots } from '../../hooks/useCardSnapshots'
import { castabilityKey, useDeckCastability } from '../../hooks/useDeckCastability'
import { useDeleteHoveredCard } from '../../hooks/useDeleteHoveredCard'
import { useCommanderNames } from '../../hooks/useCommanderNames'
import { useProfileSettings } from '../../hooks/useProfileSettings'
import { useSaltScores } from '../../hooks/useSaltScores'
import { useDeck } from '../../state/DeckContext'
import { useJumpToCardContext } from '../../state/JumpToCardContext'
import type { Board } from '../../state/types'
import { CARD_SIZES, type CardSizeKey } from '../../utils/cardSize'
import CategoryManagerModal from './CategoryManagerModal'
import DeckCardGridItem from './DeckCardGridItem'
import DeckCardGroupDropZone from './DeckCardGroupDropZone'
import DeckCardRow from './DeckCardRow'
import './deck.css'
import Chevron from '../shared/Chevron'

const BOARD_LABELS: Record<Board, string> = {
  mainboard: 'Mainboard',
  sideboard: 'Sideboard',
}

const BOARDS: Board[] = ['mainboard', 'sideboard']

type Layout = 'list' | 'grid'
type GroupBy = 'none' | 'type' | 'category'

type Props = {
  cardSize: CardSizeKey
  onCardSizeChange: (size: CardSizeKey) => void
}

function DeckPanel({ cardSize, onCardSizeChange }: Props) {
  const { deck, dispatch, addCard } = useDeck()
  const { jumpTarget, clearJumpTarget } = useJumpToCardContext()
  const { setOpenCategory } = useCategoryRecommendationsContext()
  const { setOpen: setCommanderRecommendationsOpen } = useCommanderRecommendationsContext()
  const commanderNames = useCommanderNames()
  const { deckCardStyle } = useProfileSettings()
  const [activeBoard, setActiveBoard] = useState<Board>('mainboard')
  const [layout, setLayout] = useState<Layout>('grid')
  const [groupBy, setGroupBy] = useState<GroupBy>('category')
  const [managingCategories, setManagingCategories] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const sectionRef = useRef<HTMLElement>(null)
  useDeleteHoveredCard(sectionRef, (scryfallId, board) => dispatch({ type: 'REMOVE_CARD', scryfallId, board }))

  function toggleGroup(label: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  const uniqueIds = useMemo(() => [...new Set(deck.cards.map((c) => c.scryfallId))], [deck.cards])
  const [snapshots] = useCardSnapshots(uniqueIds)
  const castability = useDeckCastability(deck, snapshots)
  const cardNames = useMemo(() => [...new Set([...snapshots.values()].map((s) => s.name))], [snapshots])
  const [saltScores] = useSaltScores(cardNames)

  // Keyed by scryfallId+board (not just scryfallId) so the same printing sitting in both boards
  // at once doesn't cross-contaminate — e.g. a mainboard singleton violation shouldn't paint a red
  // border on that same card's sideboard copy too.
  const cardIssues = useMemo(() => {
    const map = new Map<string, string[]>()
    if (!deck.format) return map
    const { issues } = computeDeckLegality(deck.cards, snapshots, deck.format)
    for (const issue of issues) {
      // Deck-wide issues (no commander, wrong deck size) have no board — not tied to a card.
      if (!issue.board) continue
      const key = `${issue.scryfallId}::${issue.board}`
      const list = map.get(key) ?? []
      list.push(issue.reason)
      map.set(key, list)
    }
    return map
  }, [deck.cards, deck.format, snapshots])

  const otherBoard: Board = activeBoard === 'mainboard' ? 'sideboard' : 'mainboard'
  const visibleCards = deck.cards.filter((c) => c.board === activeBoard)
  const canDesignateCommander = deck.format === 'commander' && activeBoard === 'mainboard'

  const entries: DeckCardEntry[] = useMemo(
    () => visibleCards.map((deckCard) => ({ deckCard, snapshot: snapshots.get(deckCard.scryfallId) })),
    [visibleCards, snapshots],
  )

  const groups = useMemo(() => {
    if (groupBy === 'type') return groupByType(entries)
    if (groupBy === 'category') return groupByCategory(entries, deck.categories)
    return [{ label: '', entries }]
  }, [groupBy, entries, deck.categories])

  // Jumping to a card takes up to three passes: switch boards first, then expand its group if
  // collapsed, then (once it's actually in the DOM) scroll to and flash the row/tile.
  useEffect(() => {
    if (!jumpTarget) return
    const deckCard = deck.cards.find((c) => c.scryfallId === jumpTarget.scryfallId)
    if (!deckCard) {
      clearJumpTarget()
      return
    }
    if (deckCard.board !== activeBoard) {
      setActiveBoard(deckCard.board)
      return
    }
    const targetGroup = groups.find((group) =>
      group.entries.some((entry) => entry.deckCard.scryfallId === deckCard.scryfallId && entry.deckCard.board === deckCard.board),
    )
    if (targetGroup && targetGroup.label !== '' && collapsedGroups.has(targetGroup.label)) {
      const label = targetGroup.label
      setCollapsedGroups((prev) => {
        const next = new Set(prev)
        next.delete(label)
        return next
      })
      return
    }
    const el = sectionRef.current?.querySelector(
      `[data-scryfall-id="${deckCard.scryfallId}"][data-board="${deckCard.board}"]`,
    )
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.classList.add('is-jump-highlight')
      const timer = setTimeout(() => el.classList.remove('is-jump-highlight'), 1600)
      clearJumpTarget()
      return () => clearTimeout(timer)
    }
    clearJumpTarget()
  }, [jumpTarget, deck.cards, activeBoard, groups, collapsedGroups, clearJumpTarget])

  // Game Changers only matter for Commander brackets, so other formats don't mark them.
  function gameChangerOf({ snapshot }: DeckCardEntry) {
    return deck.format === 'commander' && snapshot ? lookupGameChanger(snapshot.name)?.category : undefined
  }

  function renderEntries(groupEntries: DeckCardEntry[]) {
    if (layout === 'grid') {
      return (
        <div className="deck-card-grid" style={{ '--card-size': `${CARD_SIZES[cardSize]}px` } as CSSProperties}>
          {groupEntries.map(({ deckCard, snapshot }) => (
            <DeckCardGridItem
              key={`${deckCard.scryfallId}-${deckCard.board}`}
              deckCard={deckCard}
              snapshot={snapshot}
              salt={snapshot ? saltScores.get(snapshot.name) : undefined}
              issueReasons={cardIssues.get(`${deckCard.scryfallId}::${deckCard.board}`) ?? []}
              gameChanger={gameChangerOf({ deckCard, snapshot })}
              cardSize={cardSize}
              chip={deckCardStyle === 'chip'}
              avgTurn={snapshot && !isLandCard(snapshot) ? castability.get(castabilityKey(snapshot))?.expectedTurn : undefined}
              canDesignateCommander={canDesignateCommander}
              otherBoard={otherBoard}
              onSetQuantity={(quantity) =>
                dispatch({ type: 'SET_QUANTITY', scryfallId: deckCard.scryfallId, board: deckCard.board, quantity })
              }
              onRemove={() => dispatch({ type: 'REMOVE_CARD', scryfallId: deckCard.scryfallId, board: deckCard.board })}
              onSetCommander={(isCommander) =>
                dispatch({ type: 'SET_COMMANDER', scryfallId: deckCard.scryfallId, board: deckCard.board, isCommander })
              }
              onSetMark={(mark) => dispatch({ type: 'SET_CARD_MARK', scryfallId: deckCard.scryfallId, board: deckCard.board, mark })}
              onMoveBoard={() =>
                dispatch({
                  type: 'MOVE_CARD_BOARD',
                  scryfallId: deckCard.scryfallId,
                  fromBoard: deckCard.board,
                  toBoard: otherBoard,
                })
              }
            />
          ))}
        </div>
      )
    }
    return (
      <div className="deck-card-list">
        {groupEntries.map(({ deckCard, snapshot }) => (
          <DeckCardRow
            key={`${deckCard.scryfallId}-${deckCard.board}`}
            deckCard={deckCard}
            snapshot={snapshot}
            salt={snapshot ? saltScores.get(snapshot.name) : undefined}
            issueReasons={cardIssues.get(`${deckCard.scryfallId}::${deckCard.board}`) ?? []}
            gameChanger={gameChangerOf({ deckCard, snapshot })}
            categories={deck.categories}
            canDesignateCommander={canDesignateCommander}
            otherBoard={otherBoard}
            onSetQuantity={(quantity) =>
              dispatch({ type: 'SET_QUANTITY', scryfallId: deckCard.scryfallId, board: deckCard.board, quantity })
            }
            onRemove={() => dispatch({ type: 'REMOVE_CARD', scryfallId: deckCard.scryfallId, board: deckCard.board })}
            onSetCategory={(category) =>
              dispatch({ type: 'SET_CARD_CATEGORY', scryfallId: deckCard.scryfallId, board: deckCard.board, category })
            }
            onSetCommander={(isCommander) =>
              dispatch({ type: 'SET_COMMANDER', scryfallId: deckCard.scryfallId, board: deckCard.board, isCommander })
            }
            onSetMark={(mark) => dispatch({ type: 'SET_CARD_MARK', scryfallId: deckCard.scryfallId, board: deckCard.board, mark })}
            onMoveBoard={() =>
              dispatch({
                type: 'MOVE_CARD_BOARD',
                scryfallId: deckCard.scryfallId,
                fromBoard: deckCard.board,
                toBoard: otherBoard,
              })
            }
          />
        ))}
      </div>
    )
  }

  return (
    <section className="app-pane" data-tutorial-id="deck-list" aria-label="Deck list" ref={sectionRef}>
      <h2>Deck</h2>
      <div className="board-tabs" data-tutorial-id="board-tabs" role="tablist">
        {BOARDS.map((board) => (
          <button
            key={board}
            type="button"
            role="tab"
            aria-selected={activeBoard === board}
            className={activeBoard === board ? 'is-active' : ''}
            onClick={() => setActiveBoard(board)}
          >
            {BOARD_LABELS[board]}
          </button>
        ))}
      </div>

      <div className="deck-view-controls">
        <div className="deck-layout-toggle" data-tutorial-id="deck-layout-toggle" role="group" aria-label="Deck layout">
          <button type="button" className={layout === 'list' ? 'is-active' : ''} onClick={() => setLayout('list')}>
            List
          </button>
          <button type="button" className={layout === 'grid' ? 'is-active' : ''} onClick={() => setLayout('grid')}>
            Grid
          </button>
        </div>
        {layout === 'grid' && <CardSizeToggle value={cardSize} onChange={onCardSizeChange} />}
        <label>
          Group by{' '}
          <select value={groupBy} onChange={(event) => setGroupBy(event.target.value as GroupBy)}>
            <option value="none">None</option>
            <option value="type">Card type</option>
            <option value="category">Category</option>
          </select>
        </label>
        <div className="deck-view-controls__spacer" />
        {groupBy === 'category' && (
          <button type="button" data-tutorial-id="manage-categories-button" onClick={() => setManagingCategories(true)}>
            Manage categories
          </button>
        )}
      </div>

      {visibleCards.length === 0 && <p className="search-status">No cards yet — add some from search.</p>}
      {visibleCards.length > 0 && (
        <p className="deck-drag-hint">
          {groupBy === 'category' && 'Drag a card onto a category to reassign it. '}
          Press Delete over a card to remove it, Ctrl+Z to undo.
        </p>
      )}

      {groups.map((group) => {
        const isCollapsed = group.label !== '' && collapsedGroups.has(group.label)
        const category = group.label === 'Uncategorized' ? undefined : group.label
        // Recommendations are keyed off a real, user-assignable category — not the derived
        // Commanders/Uncategorized/Token Cards sections, which aren't otag-driven groupings.
        const isRecommendable =
          groupBy === 'category' && category !== undefined && category !== COMMANDERS_LABEL && category !== TOKEN_CARDS_LABEL
        // The Commanders section gets its own kind of recommendation: EDHREC's most-played cards
        // for this commander, the same list the search pane's Recommended button opens. Unlike the
        // category recommendations above it isn't tag-driven, so it works in any grouping mode.
        const isCommanderGroup = group.label === COMMANDERS_LABEL && commanderNames.length > 0
        // Cards in this group with a legality problem — lights the whole category red so a
        // collapsed or scrolled-past group still tells you it's hiding something to fix.
        const issueCount = group.entries.filter(
          ({ deckCard }) => (cardIssues.get(`${deckCard.scryfallId}::${deckCard.board}`)?.length ?? 0) > 0,
        ).length
        const gameChangerCount = group.entries.filter(gameChangerOf).length
        return (
          <DeckCardGroupDropZone
            key={group.label || 'all'}
            // Commanders is a derived section, not a real category — dropping onto it would set a
            // bogus category, so it's never a drop-to-categorize target.
            active={groupBy === 'category' && group.label !== COMMANDERS_LABEL}
            onDropCard={(scryfallId, board) => {
              if (board === null) {
                // Dragged in from search — not in the deck yet, so add it straight into this
                // category instead of trying to recategorize a nonexistent entry.
                const card = getCachedCard(scryfallId)
                if (card) addCard(card, 'mainboard', category)
                return
              }
              dispatch({ type: 'SET_CARD_CATEGORY', scryfallId, board, category })
            }}
          >
            <div
              className={`deck-card-group ${group.label ? 'has-header' : ''} ${isCollapsed ? 'is-collapsed' : ''} ${issueCount > 0 ? 'has-issue' : ''}`}
            >
              {group.label && (
                <h3 className="deck-card-group__header">
                  <button
                    type="button"
                    className="deck-card-group__toggle"
                    data-tutorial-id={isRecommendable ? 'deck-category-header' : group.label === 'Uncategorized' ? 'deck-uncategorized' : undefined}
                    aria-expanded={!isCollapsed}
                    title={
                      isCommanderGroup
                        ? "Right-click for EDHREC's most-played cards with this commander"
                        : isRecommendable
                          ? 'Right-click for card recommendations based on this category'
                          : undefined
                    }
                    onClick={() => toggleGroup(group.label)}
                    onContextMenu={
                      isCommanderGroup
                        ? (event) => {
                            event.preventDefault()
                            setCommanderRecommendationsOpen(true)
                          }
                        : isRecommendable && category !== undefined
                          ? (event) => {
                              event.preventDefault()
                              setOpenCategory(category)
                            }
                          : undefined
                    }
                  >
                    <Chevron className="deck-card-group__chevron" />
                    <span className="deck-card-group__label">{group.label}</span>
                    <span className="deck-card-group__rule" aria-hidden="true" />
                    {issueCount > 0 && (
                      <span
                        className="deck-card-group__issues"
                        title={`${issueCount} ${issueCount === 1 ? 'card has' : 'cards have'} a deck error`}
                      >
                        ⚠ {issueCount}
                      </span>
                    )}
                    {gameChangerCount > 0 && (
                      <span
                        className="deck-card-group__game-changers"
                        title={`${gameChangerCount} ${gameChangerCount === 1 ? 'Game Changer' : 'Game Changers'} in this group`}
                      >
                        {gameChangerCount} GC
                      </span>
                    )}
                    <span className="deck-card-group__count">{group.entries.length}</span>
                  </button>
                </h3>
              )}
              {!isCollapsed && renderEntries(group.entries)}
            </div>
          </DeckCardGroupDropZone>
        )
      })}

      {managingCategories && <CategoryManagerModal onClose={() => setManagingCategories(false)} />}
    </section>
  )
}

export default DeckPanel
