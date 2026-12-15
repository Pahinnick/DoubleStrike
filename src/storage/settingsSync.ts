// Tells this app's other windows that a profile's settings just changed.
//
// The main window and the dedicated Playtest window each load the profiles once, at startup, and
// keep their own copy. Without this, a setting changed in one window (say, Art chips picked from
// the main screen's Settings) never reached the other until it was reloaded — and the Playtest
// window now stays open between games, so that could be a long time. Same BroadcastChannel
// approach as deckSync.ts.

import type { ProfileSettings } from '../state/types'

export type SettingsChangedMessage = { profileId: string; settings: ProfileSettings; from: string }

const CHANNEL_NAME = 'doublestrike:settings-changed'

/** Identifies this window's own posts, which its own subscriber would otherwise hear too. */
const WINDOW_ID = Math.random().toString(36).slice(2)

function openChannel(): BroadcastChannel | null {
  return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME)
}

let outbound: BroadcastChannel | null | undefined

export function announceSettingsChanged(profileId: string, settings: ProfileSettings): void {
  if (outbound === undefined) outbound = openChannel()
  outbound?.postMessage({ profileId, settings, from: WINDOW_ID } satisfies SettingsChangedMessage)
}

/** Calls `onChanged` whenever another window changes a profile's settings. Returns the unsubscribe function. */
export function subscribeToSettingsChanges(onChanged: (profileId: string, settings: ProfileSettings) => void): () => void {
  const channel = openChannel()
  if (!channel) return () => undefined
  channel.onmessage = (event: MessageEvent<SettingsChangedMessage>) => {
    if (event.data.from !== WINDOW_ID) onChanged(event.data.profileId, event.data.settings)
  }
  return () => channel.close()
}
