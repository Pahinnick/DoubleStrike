import { useEffect, useRef, useState } from 'react'
import './App.css'
import CardHoverPreview from './components/shared/CardHoverPreview'
import { CategoryRecommendationsProvider } from './components/shared/CategoryRecommendationsContext'
import CategoryRecommendationsView from './components/shared/CategoryRecommendationsView'
import { CommanderRecommendationsProvider } from './components/shared/CommanderRecommendationsContext'
import { HoverPreviewProvider } from './components/shared/HoverPreviewContext'
import PanelResizer from './components/shared/PanelResizer'
import { SimilarCardsProvider } from './components/shared/SimilarCardsContext'
import SimilarCardsView from './components/shared/SimilarCardsView'
import CommanderRecommendationsModal from './components/search/CommanderRecommendationsModal'
import SearchPanel from './components/search/SearchPanel'
import CommanderBrowserModal from './components/deck/CommanderBrowserModal'
import DraftView from './components/draft/DraftView'
import DeckPanel from './components/deck/DeckPanel'
import DeckManagerModal from './components/deck/DeckManagerModal'
import ExportDeckModal from './components/deck/ExportDeckModal'
import FormatSelector from './components/deck/FormatSelector'
import ImportDeckModal from './components/deck/ImportDeckModal'
import DeckStatsPanel from './components/stats/DeckStatsPanel'
import HelpModal from './components/help/HelpModal'
import PlaytestIdle from './components/playtest/PlaytestIdle'
import PlaytestView from './components/playtest/PlaytestView'
import ProfileSwitcher from './components/profile/ProfileSwitcher'
import WelcomeNameModal from './components/profile/WelcomeNameModal'
import SettingsModal from './components/settings/SettingsModal'
import NotificationBanner from './components/shared/NotificationBanner'
import UpdateBanner from './components/shared/UpdateBanner'
import { applyTutorialPreconDeck, resolveTutorialPreconDeck } from './components/shared/loadTutorialPreconDeck'
import { hasSeenTutorial, TutorialProvider, useTutorialContext } from './components/shared/TutorialContext'
import TutorialOverlay from './components/shared/TutorialOverlay'
import { isDraftModeEnabled } from './config/featureFlags'
import { useCardSize } from './hooks/useCardSize'
import { isDismissableLayerOpen } from './hooks/useEscapeToClose'
import { usePanelWidth } from './hooks/usePanelWidth'
import { getPlaytestWindowMode } from './hooks/usePlaytestWindowMode'
import { useProfileSettings } from './hooks/useProfileSettings'
import { useProximityGlow } from './hooks/useProximityGlow'
import { useDeck } from './state/DeckContext'
import { DeckWorkspaceProvider } from './state/DeckListContext'
import { JumpToCardProvider } from './state/JumpToCardContext'
import { ProfileProvider, useProfiles } from './state/ProfileContext'
import {
  isPlaytestWindow,
  isPlaytestWindowIdle,
  markPlaytestWindowIdle,
  onPlaytestResumeRequested,
  onSwitchToInlineRequested,
  openDedicatedPlaytestWindow,
  resumeIdlePlaytestWindow,
} from './utils/playtestWindowBridge'
import { requestAutoOpenMultiplayer } from './utils/multiplayerEntryBridge'

const WELCOME_NAME_PROMPTED_KEY = 'mtgdb:welcomeNamePrompted'
const DEFAULT_PROFILE_NAME_PATTERN = /^(Player 1|Recovered Profile \d+)$/

function addTagToken(searchText: string, slug: string): string {
  const token = `otag:${slug}`
  const tokens = searchText.trim().split(/\s+/).filter(Boolean)
  if (tokens.includes(token)) return searchText
  return tokens.length > 0 ? `${searchText.trim()} ${token}` : token
}

function AppShell() {
  const { deck, dispatch: deckDispatch, addCard, undo, redo } = useDeck()
  const tutorial = useTutorialContext()
  const [managerOpen, setManagerOpen] = useState(false)
  const [commanderBrowserOpen, setCommanderBrowserOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Only used in 'inline' playtest-window mode (see usePlaytestWindowMode) — 'window' mode
  // never touches this, it opens a separate OS/browser window instead of swapping this one.
  const [playtestOpen, setPlaytestOpen] = useState(false)
  // Dedicated Playtest window only: showing the wallpaper rather than a game.
  const [playtestIdle, setPlaytestIdle] = useState(() => isPlaytestWindow && isPlaytestWindowIdle())
  const [draftOpen, setDraftOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [searchExpanded, setSearchExpanded] = useState(false)
  const [statsExpanded, setStatsExpanded] = useState(true)
  // User-draggable widths for the search/stats side panels (see PanelResizer) — the deck-list
  // column in between always just absorbs whatever's left (grid-template-columns' `1fr` track
  // below), so only these two ever need their own persisted preference.
  const [searchWidth, adjustSearchWidth] = usePanelWidth('mtgdb:searchPanelWidth', 320, 240, 640)
  const [statsWidth, adjustStatsWidth] = usePanelWidth('mtgdb:statsPanelWidth', 300, 220, 640)
  // Suspends .app-main's collapse/expand transition for the duration of an active drag — see
  // PanelResizer's onDragStart/onDragEnd doc for why a drag and that transition don't mix.
  const [isResizingPanel, setIsResizingPanel] = useState(false)
  const [cardSize, setCardSize] = useCardSize()
  // Also the one place that keeps the active profile's theme applied to <html data-theme="...">
  // at all times — see useProfileSettings' own doc for why this call staying mounted matters.
  const { theme } = useProfileSettings()
  useProximityGlow(theme === 'vaporwave')

  // Ctrl/Cmd+Z = undo, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z = redo, for deck edits. Skipped while a
  // text field is focused (so native text undo works), on the dedicated Playtest window (that
  // view has its own separate game state, not the deck, and this window never renders the
  // deck editor at all), and while playtesting inline in 'inline' mode (same reason, just
  // sharing this window with the deck editor instead of getting its own).
  useEffect(() => {
    if (isPlaytestWindow || playtestOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey)) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
      // Not behind a modal: an undo there changes the deck out of sight, under whatever the
      // modal is showing.
      if (isDismissableLayerOpen()) return
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault()
        undo()
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo, playtestOpen])

  // Type-to-search: the deck editor has no letter hotkeys, so a printable key pressed while
  // nothing editable has focus starts a fresh card search — the panel opens, the typed character
  // becomes the query, and focus lands in the box so the rest of the word follows. Space is left
  // alone (it activates a focused button), as are modified keys (Ctrl+Z etc. above) and anything
  // behind a modal or in Playtest, which has its own keyboard controls.
  useEffect(() => {
    if (isPlaytestWindow || playtestOpen) return
    // True between the first keystroke and focus landing in the box: a fast typist's next key can
    // arrive in that gap, and it should extend the query rather than restart it.
    let focusPending = false
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
      if (event.key.length !== 1 || event.key === ' ') return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
      if (isDismissableLayerOpen()) return
      event.preventDefault()
      const key = event.key
      setSearchText((prev) => (focusPending ? prev + key : key))
      setSearchExpanded(true)
      focusPending = true
      // The input may not exist yet when the panel was collapsed, so wait for the render.
      setTimeout(() => {
        focusPending = false
        const input = document.querySelector<HTMLInputElement>('[data-tutorial-id="search-input"]')
        if (!input) return
        input.focus()
        input.setSelectionRange(input.value.length, input.value.length)
      }, 0)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [playtestOpen])

  // Seamless window→inline handoff: the dedicated Playtest window asks us (the main window)
  // to take over in inline mode, then closes itself — see PlaytestView's toggle button and
  // utils/playtestWindowBridge. Only meaningful here, never on the dedicated window itself.
  useEffect(() => {
    if (isPlaytestWindow) return
    return onSwitchToInlineRequested(() => setPlaytestOpen(true))
  }, [])

  // On the wallpaper, "Playtest" in the main window starts a game here again.
  useEffect(() => {
    if (!playtestIdle) return
    return onPlaytestResumeRequested(resumeIdlePlaytestWindow)
  }, [playtestIdle])

  // The tour drives navigation itself rather than waiting for the user to click their way
  // there — each step names which top-level view its target lives in, so just follow it. A
  // 'playtest' step never forces the switch on a still-empty deck (nothing to goldfish, and the
  // Playtest button itself is disabled below for the same reason) — it stays put in the editor
  // instead, degrading to a plain centered tooltip with no spotlight rather than dropping the
  // tourist into an empty board where e.g. the library shuffle step has nothing to shuffle. In
  // practice this is now a rare fallback — see the precon-seeding effect just below, which fills
  // an empty deck before the tour ever gets this far.
  useEffect(() => {
    // Started from Help inside a draft, the tour waits until the draft is closed.
    if (!tutorial.currentStep || isPlaytestWindow || draftOpen) return
    setPlaytestOpen(tutorial.currentStep.view === 'playtest' && deck.cards.length > 0)
    if (tutorial.currentStep.view !== 'editor') return
    if (tutorial.currentStep.searchExpanded !== undefined) setSearchExpanded(tutorial.currentStep.searchExpanded)
    if (tutorial.currentStep.statsExpanded !== undefined) setStatsExpanded(tutorial.currentStep.statsExpanded)
  }, [tutorial.currentStep, isPlaytestWindow, draftOpen, deck.cards.length])

  // Seeds a small precon (see loadTutorialPreconDeck) the moment the tour starts on a genuinely
  // empty deck — without it the Playtest section would have nothing to goldfish, and adding a
  // card during the deck-building section wouldn't demonstrate the legality warnings the Stats
  // panel is capable of showing (the precon is already a legal, exactly-100-card singleton
  // Commander deck, so any single addition immediately trips the deck-size check). Attempt-
  // token-gated the same way PlaytestView's solo-save resume effect is: dev StrictMode's
  // mount->cleanup->remount can fire this effect twice, and only the LATEST attempt's resolved
  // cards should ever get applied.
  const preconLoadAttemptRef = useRef(0)
  useEffect(() => {
    // The tour ending (finished or skipped) cancels a seed still being fetched — otherwise the
    // precon landed in whatever deck was open when the request finally came back.
    if (!tutorial.currentStep) {
      preconLoadAttemptRef.current += 1
      return
    }
    if (tutorial.stepIndex !== 0 || deck.cards.length > 0 || isPlaytestWindow || draftOpen) return
    const attempt = ++preconLoadAttemptRef.current
    resolveTutorialPreconDeck().then((resolved) => {
      if (preconLoadAttemptRef.current !== attempt) return
      void applyTutorialPreconDeck(deckDispatch, resolved)
    })
  }, [tutorial.currentStep, tutorial.stepIndex, deck.cards.length, deckDispatch, isPlaytestWindow, draftOpen])

  if (isPlaytestWindow) {
    // There's no deck editor in this window to go back to, so leaving a game shows a wallpaper
    // and keeps the window (and its spot on a second monitor) until it's closed like any other.
    if (playtestIdle) return <PlaytestIdle onResume={resumeIdlePlaytestWindow} />
    if (deck.cards.length === 0) {
      return (
        <div className="app-loading">
          Add cards to your deck to playtest.
          <button type="button" onClick={() => window.close()}>
            Close
          </button>
        </div>
      )
    }
    return (
      <PlaytestView
        onClose={() => {
          markPlaytestWindowIdle()
          setPlaytestIdle(true)
        }}
      />
    )
  }

  if (playtestOpen) {
    return (
      <>
        <PlaytestView onClose={() => setPlaytestOpen(false)} />
        <TutorialOverlay />
      </>
    )
  }

  if (draftOpen) {
    // Draft matches open their game table inside DraftView, so the draft lasts the whole event.
    return <DraftView onClose={() => setDraftOpen(false)} />
  }

  function handleOpenPlaytest() {
    // Read fresh at click time (see getPlaytestWindowMode) rather than a hook — this button
    // doesn't render the toggle itself, so there's nothing here that needs to re-render when
    // the preference changes, just the current value at the moment of the click.
    if (getPlaytestWindowMode() === 'inline') {
      setPlaytestOpen(true)
      return
    }
    openDedicatedPlaytestWindow()
  }

  function handleSearchTextChange(next: string) {
    setSearchText(next)
    setSearchExpanded(true)
  }

  function handleAddTagToSearch(slug: string) {
    setSearchText((prev) => addTagToken(prev, slug))
    setSearchExpanded(true)
  }

  return (
    <div className="app-shell">
      {/* Grouped left to right: who (brand, profile), what (the open deck, its format, its
          commander), play (Playtest is the one primary button), deck files, then app icons. */}
      <header className="app-header">
        <div className="app-header__group app-header__brand">
          <h1>DoubleStrike</h1>
          <ProfileSwitcher />
        </div>
        <div className="app-header__group app-header__deck">
          <span className="app-header__deck-name" title={deck.name}>
            {deck.name}
          </span>
          <FormatSelector />
          {deck.format === 'commander' && (
            <button type="button" onClick={() => setCommanderBrowserOpen(true)}>
              Choose Commander
            </button>
          )}
        </div>
        <div className="app-header__group app-header__play">
          <button type="button" className="app-header__primary" data-tutorial-id="playtest-button" onClick={handleOpenPlaytest} disabled={deck.cards.length === 0}>
            Playtest
          </button>
          {/* Jumps straight into Playtest with its Multiplayer modal already open — see
              multiplayerEntryBridge's doc — so hosting/joining a pod doesn't need "Playtest" as a
              separate first click just to reach the button that used to live only in there. */}
          <button
            type="button"
            onClick={() => {
              requestAutoOpenMultiplayer()
              handleOpenPlaytest()
            }}
            disabled={deck.cards.length === 0}
            title="Host or join a multiplayer pod"
          >
            Multiplayer
          </button>
          {isDraftModeEnabled() && (
            <button type="button" onClick={() => setDraftOpen(true)}>
              Draft
            </button>
          )}
        </div>
        <div className="app-header__group app-header__files" role="group" aria-label="Deck files">
          <button type="button" onClick={() => setManagerOpen(true)}>
            My Decks
          </button>
          <button type="button" onClick={() => setImportOpen(true)}>
            Import
          </button>
          <button type="button" onClick={() => setExportOpen(true)}>
            Export
          </button>
        </div>
        <div className="app-header__group app-header__icons">
          <button type="button" className="app-header__help" aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)}>
            ⚙
          </button>
          <button
            type="button"
            className="app-header__help"
            data-tutorial-id="help-button"
            aria-label="Help"
            onClick={() => setHelpOpen(true)}
          >
            ?
          </button>
        </div>
      </header>
      <main
        className={[
          'app-main',
          !searchExpanded && 'search-collapsed',
          !statsExpanded && 'stats-collapsed',
          isResizingPanel && 'is-resizing-panel',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{
          gridTemplateColumns: [
            searchExpanded ? `${searchWidth}px` : '44px',
            searchExpanded ? '6px' : '0px',
            'minmax(320px, 1fr)',
            statsExpanded ? '6px' : '0px',
            statsExpanded ? `${statsWidth}px` : '44px',
          ].join(' '),
        }}
      >
        <SearchPanel
          onAddCard={addCard}
          text={searchText}
          onTextChange={handleSearchTextChange}
          expanded={searchExpanded}
          onExpand={() => setSearchExpanded(true)}
          onCollapse={() => setSearchExpanded(false)}
          cardSize={cardSize}
          onCardSizeChange={setCardSize}
        />
        <PanelResizer
          label="Resize search panel"
          disabled={!searchExpanded}
          onAdjust={adjustSearchWidth}
          onDragStart={() => setIsResizingPanel(true)}
          onDragEnd={() => setIsResizingPanel(false)}
        />
        <DeckPanel cardSize={cardSize} onCardSizeChange={setCardSize} />
        <PanelResizer
          label="Resize stats panel"
          disabled={!statsExpanded}
          // The stats panel sits to the right of this handle, so dragging right (positive dx)
          // shrinks it and dragging left grows it — the opposite sign from the search handle.
          onAdjust={(dx) => adjustStatsWidth(-dx)}
          onDragStart={() => setIsResizingPanel(true)}
          onDragEnd={() => setIsResizingPanel(false)}
        />
        <DeckStatsPanel
          expanded={statsExpanded}
          onExpand={() => setStatsExpanded(true)}
          onCollapse={() => setStatsExpanded(false)}
        />
      </main>
      {managerOpen && <DeckManagerModal onClose={() => setManagerOpen(false)} />}
      {commanderBrowserOpen && <CommanderBrowserModal onClose={() => setCommanderBrowserOpen(false)} />}
      {importOpen && <ImportDeckModal onClose={() => setImportOpen(false)} />}
      {exportOpen && <ExportDeckModal onClose={() => setExportOpen(false)} />}
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      <SimilarCardsView onAddTagToSearch={handleAddTagToSearch} />
      <CategoryRecommendationsView />
      <CommanderRecommendationsModal />
      <TutorialOverlay />
    </div>
  )
}

function Workspace() {
  return (
    <TutorialProvider>
      <WorkspaceInner />
    </TutorialProvider>
  )
}

function WorkspaceInner() {
  const { activeProfileId, profiles, renameProfile } = useProfiles()
  const [welcomeDismissed, setWelcomeDismissed] = useState(false)
  const tutorial = useTutorialContext()

  // First-run only: replaces the silent "Player 1"/"Recovered Profile N" default with an
  // actual question, one time, gated by a localStorage flag so it never nags again — including
  // if the user picks "Skip for now" and keeps the default name on purpose.
  const activeProfile = profiles.find((p) => p.id === activeProfileId)
  const needsWelcome =
    !welcomeDismissed &&
    activeProfile !== undefined &&
    profiles.length === 1 &&
    DEFAULT_PROFILE_NAME_PATTERN.test(activeProfile.name) &&
    localStorage.getItem(WELCOME_NAME_PROMPTED_KEY) !== 'true'

  function dismissWelcome() {
    localStorage.setItem(WELCOME_NAME_PROMPTED_KEY, 'true')
    setWelcomeDismissed(true)
  }

  // Auto-starts the tour once, the first time a profile lands here without one queued up
  // already — held off while the welcome-name prompt is still up so the two onboarding
  // flows don't stack. Never fires again afterward: start()/skip() both flip the same
  // "seen" flag the moment the tour actually runs, whether finished or skipped.
  useEffect(() => {
    if (needsWelcome || hasSeenTutorial()) return
    tutorial.start()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsWelcome])

  return (
    <>
      <DeckWorkspaceProvider key={activeProfileId} profileId={activeProfileId}>
        <HoverPreviewProvider>
          <SimilarCardsProvider>
            <CategoryRecommendationsProvider>
              <CommanderRecommendationsProvider>
                <JumpToCardProvider>
                  <AppShell />
                  <CardHoverPreview />
                </JumpToCardProvider>
              </CommanderRecommendationsProvider>
            </CategoryRecommendationsProvider>
          </SimilarCardsProvider>
        </HoverPreviewProvider>
      </DeckWorkspaceProvider>
      {needsWelcome && activeProfile && (
        <WelcomeNameModal
          currentName={activeProfile.name}
          onSubmit={(name) => {
            if (name !== activeProfile.name) void renameProfile(activeProfile.id, name)
            dismissWelcome()
          }}
          onSkip={dismissWelcome}
        />
      )}
    </>
  )
}

function App() {
  return (
    <ProfileProvider>
      <Workspace />
      {/* Skipped on the dedicated Playtest window (see isPlaytestWindow) — it and the main
          window share one Electron process, so mounting this there too would just show the
          same restart prompt twice. */}
      {!isPlaytestWindow && <UpdateBanner />}
      <NotificationBanner />
    </ProfileProvider>
  )
}

export default App
