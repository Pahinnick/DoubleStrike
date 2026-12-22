import { useState } from 'react'
import { resetInMemoryCardCache } from '../../api/scryfall'
import { resetCardSnapshotSession } from '../../hooks/useCardSnapshots'
import { resetCheapestPriceSession } from '../../hooks/useCheapestPrices'
import { useEscapeToClose } from '../../hooks/useEscapeToClose'
import { MAX_PARALLAX, useProfileSettings } from '../../hooks/useProfileSettings'
import { notifyInfo } from '../../notifications'
import { clearCardCache } from '../../storage/cardCache'
import ShortcutsModal from '../playtest/ShortcutsModal'
import ThemePicker from '../shared/ThemePicker'
import { useTutorialContext } from '../shared/TutorialContext'
import './settings.css'

type Props = {
  onClose: () => void
}

function SettingsModal({ onClose }: Props) {
  useEscapeToClose(onClose)
  const {
    theme,
    setTheme,
    hoverPreviewMode,
    setHoverPreviewMode,
    soundVolume,
    setSoundVolume,
    goldfishStatsDefault,
    setGoldfishStatsDefault,
    handDrawSide,
    setHandDrawSide,
    cardCacheEnabled,
    setCardCacheEnabled,
    boardCardStyle,
    setBoardCardStyle,
    handCardStyle,
    setHandCardStyle,
    deckCardStyle,
    setDeckCardStyle,
    parallaxStrength,
    setParallaxStrength,
  } = useProfileSettings()
  const tutorial = useTutorialContext()
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [clearingCache, setClearingCache] = useState(false)

  async function handleClearCardCache() {
    setClearingCache(true)
    try {
      await clearCardCache()
      resetInMemoryCardCache()
      resetCardSnapshotSession()
      resetCheapestPriceSession()
      notifyInfo('Cleared cached card data.')
    } finally {
      setClearingCache(false)
    }
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Settings" onClick={onClose}>
      <div className="modal-content settings-modal" onClick={(event) => event.stopPropagation()}>
        <h2>Settings</h2>

        <section className="settings-modal__section">
          <h3>Theme</h3>
          <ThemePicker theme={theme} onChange={setTheme} />
        </section>

        <section className="settings-modal__section">
          <h3>Card hover preview</h3>
          <label className="settings-modal__radio-row">
            <input type="radio" name="hover-preview-mode" checked={hoverPreviewMode === 'always'} onChange={() => setHoverPreviewMode('always')} />
            Always show on hover
          </label>
          <label className="settings-modal__radio-row">
            <input type="radio" name="hover-preview-mode" checked={hoverPreviewMode === 'alt'} onChange={() => setHoverPreviewMode('alt')} />
            Hold Alt to preview (also how Alt+scroll resizes it)
          </label>
        </section>

        <section className="settings-modal__section">
          <h3>UI sound</h3>
          <label className="settings-modal__slider-row">
            <span>Sound volume</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(soundVolume * 100)}
              onChange={(event) => setSoundVolume(Number(event.target.value) / 100)}
            />
            <span className="settings-modal__slider-value">{Math.round(soundVolume * 100)}%</span>
          </label>
          <p className="settings-modal__hint">
            Hover/tap/draw/shuffle cues everywhere in the app, not the table radio — that has its own volume slider in the radio panel.
          </p>
        </section>

        <section className="settings-modal__section">
          <h3>Playmat depth</h3>
          <label className="settings-modal__slider-row">
            <span>Parallax</span>
            <input
              type="range"
              min={0}
              max={MAX_PARALLAX * 100}
              step={25}
              value={Math.round(parallaxStrength * 100)}
              onChange={(event) => setParallaxStrength(Number(event.target.value) / 100)}
            />
            <span className="settings-modal__slider-value">{parallaxStrength === 0 ? 'Off' : `${parallaxStrength}×`}</span>
          </label>
          <p className="settings-modal__hint">
            How much the painted playmats' layers shift against each other as you pan the table. Off keeps them flat.
          </p>
        </section>

        <section className="settings-modal__section">
          <h3>Card data cache</h3>
          <label className="settings-modal__checkbox-row">
            <input type="checkbox" checked={cardCacheEnabled} onChange={(event) => setCardCacheEnabled(event.target.checked)} />
            Cache fetched card data locally
          </label>
          <p className="settings-modal__hint">
            Keeps card names, mana costs, and art on this device so they don't need to be re-fetched from Scryfall next time. On by
            default; turning it off still works normally for this session, it just won't be remembered next launch.
          </p>
          <button type="button" onClick={handleClearCardCache} disabled={clearingCache}>
            {clearingCache ? 'Clearing…' : 'Clear cached card data'}
          </button>
        </section>

        <section className="settings-modal__section">
          <h3>Playtest</h3>
          <label className="settings-modal__checkbox-row">
            <input type="checkbox" checked={goldfishStatsDefault} onChange={(event) => setGoldfishStatsDefault(event.target.checked)} />
            Show goldfish practice stats by default
          </label>
          <p className="settings-modal__hint">Which side of your hand a freshly-drawn card lands on.</p>
          <label className="settings-modal__radio-row">
            <input type="radio" name="hand-draw-side" checked={handDrawSide === 'left'} onChange={() => setHandDrawSide('left')} />
            Left
          </label>
          <label className="settings-modal__radio-row">
            <input type="radio" name="hand-draw-side" checked={handDrawSide === 'right'} onChange={() => setHandDrawSide('right')} />
            Right
          </label>
          <p className="settings-modal__hint">How cards on the battlefield are drawn. Hover still shows the full card either way.</p>
          <label className="settings-modal__radio-row">
            <input type="radio" name="board-card-style" checked={boardCardStyle === 'card'} onChange={() => setBoardCardStyle('card')} />
            Full card
          </label>
          <label className="settings-modal__radio-row">
            <input type="radio" name="board-card-style" checked={boardCardStyle === 'chip'} onChange={() => setBoardCardStyle('chip')} />
            Art chips, portrait: art, name, type and power/toughness
          </label>
          <label className="settings-modal__radio-row">
            <input type="radio" name="board-card-style" checked={boardCardStyle === 'chip-wide'} onChange={() => setBoardCardStyle('chip-wide')} />
            Art chips, landscape: wider, shorter tiles that show more of the art
          </label>
          <p className="settings-modal__hint">How cards in your hand are drawn.</p>
          <label className="settings-modal__radio-row">
            <input type="radio" name="hand-card-style" checked={handCardStyle === 'card'} onChange={() => setHandCardStyle('card')} />
            Full card
          </label>
          <label className="settings-modal__radio-row">
            <input type="radio" name="hand-card-style" checked={handCardStyle === 'chip'} onChange={() => setHandCardStyle('chip')} />
            Art chips, portrait
          </label>
          <p className="settings-modal__hint">How cards in the deck editor's grid view and in card search results are drawn. The list view stays as it is.</p>
          <label className="settings-modal__radio-row">
            <input type="radio" name="deck-card-style" checked={deckCardStyle === 'card'} onChange={() => setDeckCardStyle('card')} />
            Full card
          </label>
          <label className="settings-modal__radio-row">
            <input type="radio" name="deck-card-style" checked={deckCardStyle === 'chip'} onChange={() => setDeckCardStyle('chip')} />
            Art chips, portrait
          </label>
        </section>

        <section className="settings-modal__section">
          <h3>Keybinds</h3>
          <button type="button" onClick={() => setShortcutsOpen(true)}>
            View keyboard/mouse shortcuts
          </button>
        </section>

        <section className="settings-modal__section">
          <h3>Help</h3>
          <button
            type="button"
            onClick={() => {
              tutorial.start()
              onClose()
            }}
          >
            Replay Tour
          </button>
        </section>

        <section className="settings-modal__section">
          <h3>About</h3>
          <p className="settings-modal__hint">DoubleStrike v{__APP_VERSION__}</p>
        </section>

        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  )
}

export default SettingsModal
