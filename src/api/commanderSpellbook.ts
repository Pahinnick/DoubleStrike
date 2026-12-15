// Commander Spellbook (commanderspellbook.com) knows the official Game Changers list, which cards
// are mass land denial or extra turns, and every known combo — its /estimate-bracket endpoint
// checks a whole decklist for all of them in one request. See engine/deckBracket.ts.
//
// The installed app runs from http://127.0.0.1, which Spellbook's CORS rules don't allow, so in
// Electron the request goes through the main process (electron/net.cjs). Plain browser dev on
// localhost is allowed, and fetches directly.

const ESTIMATE_BRACKET_URL = 'https://backend.commanderspellbook.com/estimate-bracket'

export type BracketRequest = {
  commanders: string[]
  main: { name: string; quantity: number }[]
}

export async function fetchBracketEstimate(request: BracketRequest): Promise<unknown> {
  const bridge = window.electronNet?.estimateCommanderBracket
  if (bridge) return bridge(request)
  const res = await fetch(ESTIMATE_BRACKET_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      commanders: request.commanders.map((card) => ({ card })),
      main: request.main.map((c) => ({ card: c.name, quantity: c.quantity })),
    }),
  })
  if (!res.ok) throw new Error(`Commander Spellbook returned ${res.status}`)
  return res.json()
}
