/**
 * Tiny one-shot signal so the top-level "Multiplayer" button (deck editor header — see App.tsx)
 * can jump straight into Playtest with its Multiplayer modal already open, instead of requiring
 * "Playtest" then "Multiplayer" as two separate clicks.
 *
 * A plain localStorage flag rather than a prop threaded through PlaytestView: entering Playtest
 * can mean popping out into a whole separate dedicated-window renderer process (see
 * usePlaytestWindowMode/playtestWindowBridge), which a prop can't cross but localStorage — shared
 * across renderer windows in Electron, same as that hook's own mode preference — already does.
 * Consumed (and cleared) by PlaytestView's mount effect so it never re-fires on a later solo
 * resume that wasn't asked for.
 */
const FLAG_KEY = 'mtgdb:autoOpenMultiplayerOnPlaytestMount'

export function requestAutoOpenMultiplayer(): void {
  localStorage.setItem(FLAG_KEY, 'true')
}

/** True at most once per request — clears the flag as a side effect, so call this exactly once
 *  (PlaytestView's mount effect) rather than wherever convenient. */
export function consumeAutoOpenMultiplayerRequest(): boolean {
  const requested = localStorage.getItem(FLAG_KEY) === 'true'
  if (requested) localStorage.removeItem(FLAG_KEY)
  return requested
}

/**
 * Carrying a guest's seat across the Playtest window toggle (inline ⇄ own window). The window
 * being left writes the room code, its player id and its join key here; the window that opens
 * reads them, joins the same room under the same id and key, and the host hands back the same seat
 * (the rejoin path guest auto-reconnect already uses). The board itself comes back through the game autosave. Only for
 * guests: the host's window *is* the pod, so closing it would end the game for everyone.
 *
 * Read with peek and cleared separately, rather than consumed in one call, because the reader is
 * a lazy useState initializer, which React's StrictMode runs twice in development.
 */
const REJOIN_KEY = 'mtgdb:podRejoinAfterWindowSwitch'
/** A request older than this is a leftover (the other window never opened), not a handoff. */
const REJOIN_MAX_AGE_MS = 60_000

export type PodRejoinRequest = { roomCode: string; playerId: string; joinKey: string; at: number }

/** `joinKey` is the old connection's: the host only lets a playerId back in with the key it first
 *  arrived with. It stays on this machine (localStorage), never sent anywhere but that host. */
export function requestPodRejoin(roomCode: string, playerId: string, joinKey: string): void {
  localStorage.setItem(REJOIN_KEY, JSON.stringify({ roomCode, playerId, joinKey, at: Date.now() } satisfies PodRejoinRequest))
}

export function peekPodRejoinRequest(): PodRejoinRequest | null {
  try {
    const request = JSON.parse(localStorage.getItem(REJOIN_KEY) ?? 'null') as PodRejoinRequest | null
    if (!request || typeof request.roomCode !== 'string' || typeof request.playerId !== 'string' || typeof request.joinKey !== 'string') return null
    return Date.now() - request.at <= REJOIN_MAX_AGE_MS ? request : null
  } catch {
    return null
  }
}

export function clearPodRejoinRequest(): void {
  localStorage.removeItem(REJOIN_KEY)
}
