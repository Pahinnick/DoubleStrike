// Network fetches that the renderer can't make itself because of CORS, run in the main process
// (Node, no same-origin policy): Archidekt's deck API for link-based deck import, and Commander
// Spellbook's bracket check.
const { ipcMain } = require('electron')

function registerNetIpc() {
  ipcMain.handle('net:fetchArchidektDeck', async (_event, deckId) => {
    // Only ever hit the decks endpoint with a numeric id — never interpolate arbitrary
    // renderer input into the URL.
    if (!/^\d+$/.test(String(deckId))) {
      throw new Error('Invalid Archidekt deck id')
    }
    const res = await fetch(`https://archidekt.com/api/decks/${deckId}/`)
    if (!res.ok) {
      throw new Error(`Archidekt returned ${res.status}`)
    }
    return res.json()
  })

  // Commander Spellbook's deck bracket check (src/api/commanderSpellbook.ts). Only card names and
  // quantities are passed on, re-checked here, so the renderer can't send anything else.
  ipcMain.handle('net:estimateCommanderBracket', async (_event, request) => {
    const isName = (n) => typeof n === 'string' && n.length > 0 && n.length <= 200
    const commanders = Array.isArray(request?.commanders) ? request.commanders : []
    const main = Array.isArray(request?.main) ? request.main : []
    if (commanders.length > 4 || main.length > 400 || !commanders.every(isName)) {
      throw new Error('Invalid decklist')
    }
    if (!main.every((c) => isName(c?.name) && Number.isInteger(c?.quantity) && c.quantity > 0 && c.quantity <= 250)) {
      throw new Error('Invalid decklist')
    }
    const res = await fetch('https://backend.commanderspellbook.com/estimate-bracket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        commanders: commanders.map((card) => ({ card })),
        main: main.map((c) => ({ card: c.name, quantity: c.quantity })),
      }),
    })
    if (!res.ok) {
      throw new Error(`Commander Spellbook returned ${res.status}`)
    }
    return res.json()
  })
}

// While a player is in a live game (multiplayer pod, draft, draft match), Chromium must not throttle
// this window in the background: its reconnect backoff and board heartbeat are timers, and a
// throttled window that's merely behind Discord could take a minute to come back after a network
// blip, invisible to everyone else meanwhile. Switched back on as soon as they leave the game.
function registerBackgroundIpc() {
  ipcMain.handle('net:setBackgroundActive', (event, active) => {
    event.sender.setBackgroundThrottling(!active)
  })
}

module.exports = { registerNetIpc, registerBackgroundIpc }
