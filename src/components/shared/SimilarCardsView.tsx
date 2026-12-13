import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { getCardPrints, getDisplayImage, ScryfallApiError } from '../../api/scryfall'
import type { ScryfallCard } from '../../api/scryfallTypes'
import { rankDeckSynergy, sortSynergyCandidates, type SynergyCandidate } from '../../engine/deckSynergy'
import { findSimilarCards, getTagsForCard } from '../../engine/similarCards'
import { useCardCoplays } from '../../hooks/useCardCoplays'
import { useLoadMoreTrigger, usePagedCards } from '../../hooks/usePagedCards'
import { SIMILAR_POOL_SIZE, useSimilarByText } from '../../hooks/useSimilarByText'
import { SIMILAR_SORT_OPTIONS, sortSimilarMatches, type SimilarSort } from '../../engine/similarCardSort'
import { useCommanderColorIdentity } from '../../hooks/useCommanderColorIdentity'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { useSaltScores } from '../../hooks/useSaltScores'
import { useDeck } from '../../state/DeckContext'
import type { FoilKind } from '../../state/types'
import { loadOrBuildTagIndex, type TagIndexData } from '../../storage/tagIndex'
import type { Color } from '../../utils/colors'
import { FOIL_OPTIONS } from '../../utils/foil'
import { formatUsd, getCardUsdPrice } from '../../utils/price'
import FoilShine from './FoilShine'
import { useSimilarCardsContext } from './SimilarCardsContext'
import SimilarCardRow from './SimilarCardRow'
import './similarCards.css'

type Status = 'idle' | 'loading' | 'error' | 'ready'
type Match = { card: ScryfallCard; matchCount: number; matchedTags: string[] }

/** Cards shown per page; scrolling to the bottom of a tab loads the next page. */
const PAGE_SIZE = 60
/** The most cards any tab ranks — and what a non-default sort loads in one go. */
const POOL_SIZE = SIMILAR_POOL_SIZE
const FIRST_PAGES: Record<SuggestionView, number> = { tags: PAGE_SIZE, synergy: PAGE_SIZE, played: PAGE_SIZE, similar: PAGE_SIZE }

/** The suggestions area's four lists: cards sharing this card's tags; two from EDHREC's page for
 *  this card (see engine/deckSynergy.ts) — the strongest pairings, and the most common ones; and
 *  cards whose rules text does the same job (see engine/similarText.ts). */
type SuggestionView = 'tags' | 'synergy' | 'played' | 'similar'

function isEdhrecView(view: SuggestionView): view is 'synergy' | 'played' {
  return view === 'synergy' || view === 'played'
}

const SUGGESTION_VIEWS: { value: SuggestionView; label: string; hint?: string }[] = [
  { value: 'tags', label: 'Suggested cards' },
  {
    value: 'synergy',
    label: 'Highest synergy',
    hint: 'Cards far more likely than chance to be in a deck with this one — combo and theme partners, from EDHREC.',
  },
  {
    value: 'played',
    label: 'Most played with this card',
    hint: 'What decks running this card most often include alongside it, from EDHREC.',
  },
  {
    value: 'similar',
    label: 'Similar cards',
    hint: 'Cards whose rules text does the same job — alternatives and replacements. Sort by price for budget swaps.',
  },
]

function edhrecCaptions(candidate: SynergyCandidate, view: 'synergy' | 'played'): string[] {
  const pct = candidate.playRate * 100
  const share = `In ${pct >= 1 ? Math.round(pct) : '<1'}% of its decks`
  if (view === 'played') return [share]
  // One source card, so the synergy score is exactly ln(lift).
  // Short enough for a ~170px tile; the tab's hint line says what it's more likely than.
  return [`${Math.exp(candidate.synergy).toFixed(1)}× more likely`, share]
}

type Props = {
  onAddTagToSearch: (slug: string) => void
}

function SimilarCardsView({ onAddTagToSearch }: Props) {
  const { openCard, setOpenCard } = useSimilarCardsContext()
  const { deck, dispatch, addCard, setCardPrinting } = useDeck()

  // Suggestions stay within the commander's color identity ("at most", same default as the
  // advanced search Color identity filter), so they're actually castable in this deck.
  const commanderIdentity = useCommanderColorIdentity()

  const [tagIndex, setTagIndex] = useState<TagIndexData | null>(null)
  const [indexStatus, setIndexStatus] = useState<Status>('idle')
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [sort, setSort] = useState<SimilarSort>('match')
  const [prints, setPrints] = useState<ScryfallCard[]>([])
  const [printsStatus, setPrintsStatus] = useState<Status>('idle')
  const [selectedPrint, setSelectedPrint] = useState<ScryfallCard | null>(null)

  const [view, setView] = useState<SuggestionView>('tags')
  // How far each tab has been scrolled into its pool — it grows a page at a time as the bottom of
  // the list comes into view. A sort other than "Best match" loads the whole pool instead, since
  // the cheapest (or A–Z first) card could be anywhere in it.
  const [shown, setShown] = useState<Record<SuggestionView, number>>(FIRST_PAGES)
  const loadAll = sort !== 'match'
  const limitFor = (v: SuggestionView) => (loadAll ? POOL_SIZE : shown[v])

  // Fetched as soon as a card opens (one cached EDHREC request), so switching tabs is instant.
  const coplays = useCardCoplays(openCard?.name ?? null, Boolean(openCard))
  const edhrecRanked = useMemo(() => {
    if (!openCard || !isEdhrecView(view) || coplays.coplays.length === 0) return []
    return sortSynergyCandidates(rankDeckSynergy([{ name: openCard.name, coplays: coplays.coplays }], new Set()), view).slice(0, POOL_SIZE)
  }, [openCard, view, coplays.coplays])
  // EDHREC hands over Scryfall ids directly, resolved a page at a time through the same cached
  // collection endpoint as everything else.
  const edhrecPages = usePagedCards(
    edhrecRanked.map((c) => c.scryfallId),
    'id',
    isEdhrecView(view) ? limitFor(view) : 0,
  )
  const edhrecCards = edhrecPages.cards

  // "Similar cards": loaded only once that tab is opened — the first time ever, it downloads every
  // card's rules text (~25 MB), which nobody should pay for just by right-clicking a card.
  const byText = useSimilarByText(openCard?.oracle_id ?? null, Boolean(openCard) && view === 'similar')
  const textPages = usePagedCards(
    byText.matches.map((m) => m.oracleId),
    'oracle_id',
    view === 'similar' ? limitFor('similar') : 0,
  )
  const textCards = textPages.cards

  const saltLookupNames = useMemo(() => (openCard ? [openCard.name] : []), [openCard])
  const [saltScores] = useSaltScores(saltLookupNames)

  // Load (or reuse) the tag index once — cached after the first open, even across drilling into other cards.
  useEffect(() => {
    if (!openCard || tagIndex) return
    let cancelled = false
    setIndexStatus('loading')
    loadOrBuildTagIndex()
      .then((index) => {
        if (cancelled) return
        setTagIndex(index)
        setIndexStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setIndexStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [openCard, tagIndex])

  // The tag tab's whole pool for the open card (including after drilling into a match), best first;
  // card data for it arrives a page at a time.
  const rankedTags = useMemo(
    () => (openCard && tagIndex ? findSimilarCards(tagIndex, openCard.oracle_id, POOL_SIZE) : []),
    [openCard, tagIndex],
  )
  const tagPages = usePagedCards(
    rankedTags.map((r) => r.oracleId),
    'oracle_id',
    limitFor('tags'),
  )
  const matches: Match[] = rankedTags.slice(0, limitFor('tags')).flatMap((r) => {
    const card = tagPages.cards.get(r.oracleId)
    return card ? [{ card, matchCount: r.matchCount, matchedTags: r.matchedTags }] : []
  })
  const matchesStatus: Status = !openCard || !tagIndex ? 'idle' : rankedTags.length > 0 && tagPages.settled === 0 ? 'loading' : 'ready'

  // The tab on screen: whether its pool runs past what's loaded, and the scroll trigger that
  // loads the next page (and keeps topping up a page that colour filtering thinned out).
  const poolSize = view === 'tags' ? rankedTags.length : view === 'similar' ? byText.matches.length : edhrecRanked.length
  const activePages = view === 'tags' ? tagPages : view === 'similar' ? textPages : edhrecPages
  const hasMore = limitFor(view) < poolSize
  const loadMore = useCallback(() => setShown((prev) => ({ ...prev, [view]: prev[view] + PAGE_SIZE })), [view])
  const loadMoreRef = useLoadMoreTrigger(loadMore, !hasMore || activePages.loading)

  // A newly-opened card starts with no tag filter, no picked-art override, and back on the
  // default ranking — drilling into a suggestion is a fresh question, so a price sort left over
  // from the previous card would silently reframe the new one's results.
  useEffect(() => {
    setActiveTag(null)
    setSelectedPrint(null)
    setSort('match')
    setView('tags')
    setShown(FIRST_PAGES)
  }, [openCard])

  // Every printing of the open card, for the art-selection row.
  useEffect(() => {
    if (!openCard) {
      setPrints([])
      setPrintsStatus('idle')
      return
    }
    let cancelled = false
    const controller = new AbortController()
    // Cleared before the request, not just replaced after it: until the new list arrives the
    // art and foil rows would still be the previous card's, and clicking one changed that card.
    setPrints([])
    setPrintsStatus('loading')
    getCardPrints(openCard.oracle_id, controller.signal)
      .then((result) => {
        if (cancelled) return
        setPrints(result)
        setPrintsStatus('ready')
      })
      .catch((err: unknown) => {
        if (cancelled || controller.signal.aborted) return
        if (err instanceof ScryfallApiError && err.code === 'not_found') {
          setPrints([])
          setPrintsStatus('ready')
          return
        }
        setPrintsStatus('error')
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [openCard])

  useEscapeToClose(() => setOpenCard(null), Boolean(openCard))

  // Deck entries (any board) currently using some printing of this Oracle card — used both to
  // highlight the active art and to decide whether picking an art swaps those entries' printing
  // versus adding the card to the deck fresh.
  const printIds = useMemo(() => new Set(prints.map((p) => p.id)), [prints])
  const deckMatches = useMemo(() => deck.cards.filter((c) => printIds.has(c.scryfallId)), [deck.cards, printIds])

  function handleSelectPrint(printCard: ScryfallCard) {
    setSelectedPrint(printCard)
    if (deckMatches.length > 0) {
      for (const match of deckMatches) {
        if (match.scryfallId !== printCard.id) setCardPrinting(printCard, match.scryfallId, match.board)
      }
      return
    }
    addCard(printCard)
  }

  // Applies to every copy of this card currently in the deck (any board/printing) — same
  // "all matches" behavior as handleSelectPrint, just setting a cosmetic flag instead of swapping
  // scryfallId. Survives a later art swap since SET_PRINTING only ever touches scryfallId.
  function handleSelectFoil(foil: FoilKind | undefined) {
    for (const match of deckMatches) {
      dispatch({ type: 'SET_CARD_FOIL', scryfallId: match.scryfallId, board: match.board, foil })
    }
  }

  if (!openCard) return null

  const heroImage = getDisplayImage(selectedPrint ?? openCard)
  const heroPrice = getCardUsdPrice(selectedPrint ?? openCard)
  // All matches share one foil setting in practice (handleSelectFoil always sets every one of
  // them together) — the first is as good a source of truth as any.
  const currentFoil = deckMatches[0]?.foil
  const saltScore = saltScores.get(openCard.name)
  const cardTags = tagIndex ? getTagsForCard(tagIndex, openCard.oracle_id) : []
  const identityMatches = commanderIdentity
    ? matches.filter((m) => m.card.color_identity.every((c) => commanderIdentity.has(c as Color)))
    : matches
  const filteredMatches = activeTag ? identityMatches.filter((m) => m.matchedTags.includes(activeTag)) : identityMatches
  // Capped at MAX_MATCHES (75) upstream, so re-sorting on every render is cheap enough not to
  // need memoizing — and it can't be memoized here anyway, below the `if (!openCard)` return.
  const visibleMatches = sortSimilarMatches(filteredMatches, sort)
  // The EDHREC tabs, kept to the same colour identity as the tag list.
  const edhrecVisible = edhrecRanked.slice(0, isEdhrecView(view) ? limitFor(view) : 0).flatMap((candidate) => {
    const card = edhrecCards.get(candidate.scryfallId)
    if (!card) return []
    if (commanderIdentity && !card.color_identity.every((c) => commanderIdentity.has(c as Color))) return []
    return [{ candidate, card }]
  })
  // "Similar cards": same colour filter, and the tag list's sort menu (matchCount carries the
  // similarity as a percentage, so "Best match" means most similar).
  const textMatches = byText.matches.slice(0, limitFor('similar')).flatMap((match) => {
    const card = textCards.get(match.oracleId)
    if (!card) return []
    if (commanderIdentity && !card.color_identity.every((c) => commanderIdentity.has(c as Color))) return []
    return [{ card, matchCount: Math.round(match.score * 100) }]
  })
  const visibleTextMatches = sortSimilarMatches(textMatches, sort)
  // Sits after the active tab's last card: scrolling it into view loads the next page.
  const loadMoreRow = hasMore ? (
    <div ref={loadMoreRef} className="similar-cards-panel__load-more" role="status">
      {activePages.loading ? 'Loading more cards…' : ''}
    </div>
  ) : null

  return createPortal(
    <div className="similar-cards-overlay" onClick={() => setOpenCard(null)}>
      <div className="similar-cards-panel" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="similar-cards-panel__close" onClick={() => setOpenCard(null)} aria-label="Close">
          ×
        </button>

        <div className="similar-cards-panel__header">
          {heroImage && (
            <img className="similar-cards-panel__hero" src={heroImage.large ?? heroImage.normal} alt={openCard.name} />
          )}
          <div className="similar-cards-panel__header-info">
            <h2>{openCard.name}</h2>
            {(heroPrice !== undefined || typeof saltScore === 'number') && (
              <p className="similar-cards-panel__price-salt">
                {heroPrice !== undefined && <span>{formatUsd(heroPrice)}</span>}
                {typeof saltScore === 'number' && <span title="EDHREC salt score">🧂 {saltScore.toFixed(1)} salt</span>}
              </p>
            )}

            {indexStatus === 'loading' && (
              <p className="search-status">Loading tag data (first time only, a few seconds)…</p>
            )}
            {indexStatus === 'error' && <p className="search-status search-status--error">Couldn't load tag data.</p>}

            {tagIndex && (
              <div className="similar-cards-panel__tags">
                {cardTags.length === 0 && <p className="search-status">No tags found for this card.</p>}
                {cardTags.map((tag) => {
                  const label = tagIndex.tagLabels[tag.slug] ?? tag.slug
                  return (
                    <span key={tag.slug} className={`tag-chip ${activeTag === tag.slug ? 'is-active' : ''}`}>
                      <button
                        type="button"
                        className="tag-chip__label"
                        title="Filter the list below to this tag"
                        onClick={() => {
                          // Tags only narrow the tag-based list, so a click brings that list up.
                          setView('tags')
                          setActiveTag((current) => (current === tag.slug ? null : tag.slug))
                        }}
                      >
                        {label}
                      </button>
                      <button
                        type="button"
                        className="tag-chip__add"
                        title="Add to search"
                        aria-label={`Add ${label} to search`}
                        onClick={() => onAddTagToSearch(tag.slug)}
                      >
                        +
                      </button>
                    </span>
                  )
                })}
              </div>
            )}

            {deckMatches.length > 0 && (
              <div className="similar-cards-panel__foil-selection">
                <h3>Foil</h3>
                <div className="foil-swatches">
                  <button
                    type="button"
                    className={`foil-swatch ${!currentFoil ? 'is-selected' : ''}`}
                    onClick={() => handleSelectFoil(undefined)}
                  >
                    <span className="foil-swatch__none">None</span>
                  </button>
                  {FOIL_OPTIONS.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={`foil-swatch ${currentFoil === option.id ? 'is-selected' : ''}`}
                      onClick={() => handleSelectFoil(option.id)}
                    >
                      <span className="foil-swatch__art">
                        <FoilShine foil={option.id} preview />
                      </span>
                      <span className="foil-swatch__label">{option.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {printsStatus === 'error' && <p className="search-status search-status--error">Couldn't load other printings.</p>}
            {prints.length > 1 && (
              <div className="similar-cards-panel__art-selection">
                <h3>Choose art{deckMatches.length > 0 ? ' (updates the copy in your deck)' : ''}</h3>
                <div className="art-swatches">
                  {prints.map((print) => {
                    const art = getDisplayImage(print)
                    const isSelected = deckMatches.some((m) => m.scryfallId === print.id)
                    const year = print.released_at?.slice(0, 4)
                    return (
                      <button
                        type="button"
                        key={print.id}
                        className={`art-swatch ${isSelected ? 'is-selected' : ''}`}
                        title={`${print.set_name ?? print.set ?? ''}${year ? ` (${year})` : ''}`}
                        onClick={() => handleSelectPrint(print)}
                      >
                        {art && <img src={art.art_crop ?? art.normal} alt={`${openCard.name} — ${print.set_name ?? print.set}`} />}
                        <span className="art-swatch__label">
                          {print.set?.toUpperCase()}
                          {year ? ` · ${year}` : ''}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="similar-cards-panel__suggestions">
          <div className="similar-cards-panel__suggestions-header">
            <div className="similar-cards-panel__views" role="tablist" aria-label="Suggestions">
              {SUGGESTION_VIEWS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={view === option.value}
                  className={`similar-cards-panel__view ${view === option.value ? 'is-active' : ''}`}
                  onClick={() => setView(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {((view === 'tags' && visibleMatches.length > 1) || (view === 'similar' && visibleTextMatches.length > 1)) && (
              <label className="similar-cards-panel__sort">
                Sort by
                <select value={sort} onChange={(event) => setSort(event.target.value as SimilarSort)}>
                  {SIMILAR_SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {view === 'similar' && (
            <div className="similar-cards-panel__list">
              <p className="search-status similar-cards-panel__view-hint">{SUGGESTION_VIEWS.find((v) => v.value === view)?.hint}</p>
              {byText.status === 'downloading' && (
                <p className="search-status">Downloading every card's rules text — first time only, about 25 MB…</p>
              )}
              {byText.status === 'loading' && <p className="search-status">Comparing rules text…</p>}
              {byText.status === 'error' && <p className="search-status search-status--error">Couldn't load card text — check your connection.</p>}
              {byText.status === 'ready' && visibleTextMatches.length === 0 && (
                <p className="search-status">
                  {byText.matches.length === 0
                    ? 'This card has no rules text to compare.'
                    : hasMore || textPages.loading
                      ? 'Loading cards…'
                      : "None of these fit your commander's color identity."}
                </p>
              )}
              {visibleTextMatches.map(({ card, matchCount }) => (
                <SimilarCardRow key={card.id} card={card} matchCount={matchCount} captionLines={[`${matchCount}% similar`]} onAdd={() => addCard(card)} />
              ))}
              {loadMoreRow}
            </div>
          )}
          {isEdhrecView(view) && (
            <div className="similar-cards-panel__list">
              <p className="search-status similar-cards-panel__view-hint">{SUGGESTION_VIEWS.find((v) => v.value === view)?.hint}</p>
              {coplays.status === 'loading' && <p className="search-status">Loading from EDHREC…</p>}
              {coplays.status === 'error' && <p className="search-status search-status--error">Couldn't reach EDHREC — check your connection.</p>}
              {coplays.status === 'empty' && <p className="search-status">EDHREC has no data for this card yet.</p>}
              {coplays.status === 'ready' && edhrecVisible.length === 0 && (
                <p className="search-status">
                  {edhrecRanked.length === 0
                    ? 'No strong pairings for this card.'
                    : hasMore || edhrecPages.loading
                      ? 'Loading cards…'
                      : "None of these fit your commander's color identity."}
                </p>
              )}
              {edhrecVisible.map(({ candidate, card }) => (
                <SimilarCardRow key={card.id} card={card} matchCount={0} captionLines={edhrecCaptions(candidate, view)} onAdd={() => addCard(card)} />
              ))}
              {loadMoreRow}
            </div>
          )}
          <div className="similar-cards-panel__list" hidden={view !== 'tags'}>
            {matchesStatus === 'loading' && <p className="search-status">Finding similar cards…</p>}
            {matchesStatus === 'ready' && visibleMatches.length === 0 && cardTags.length > 0 && (
              <p className="search-status">
                {hasMore || tagPages.loading
                  ? 'Loading cards…'
                  : matches.length > 0 && identityMatches.length === 0
                  ? "No matching cards fit your commander's color identity."
                  : activeTag
                    ? 'No other cards share this tag.'
                    : 'No other cards share these tags yet.'}
              </p>
            )}
            {visibleMatches.map(({ card, matchCount }) => (
              <SimilarCardRow key={card.id} card={card} matchCount={matchCount} onAdd={() => addCard(card)} />
            ))}
            {view === 'tags' && loadMoreRow}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default SimilarCardsView
