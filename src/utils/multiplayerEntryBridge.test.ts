import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearPodRejoinRequest, peekPodRejoinRequest, requestPodRejoin } from './multiplayerEntryBridge'

afterEach(() => {
  clearPodRejoinRequest()
  vi.useRealTimers()
})

describe('pod rejoin across the window toggle', () => {
  it('hands the room code and player id to the next window', () => {
    requestPodRejoin('ABCD', 'player-1', 'key-1')
    expect(peekPodRejoinRequest()).toMatchObject({ roomCode: 'ABCD', playerId: 'player-1', joinKey: 'key-1' })
  })

  it('survives repeated peeks until cleared (StrictMode reads twice)', () => {
    requestPodRejoin('ABCD', 'player-1', 'key-1')
    peekPodRejoinRequest()
    expect(peekPodRejoinRequest()).not.toBeNull()
    clearPodRejoinRequest()
    expect(peekPodRejoinRequest()).toBeNull()
  })

  it('ignores a leftover request from a window that never opened', () => {
    vi.useFakeTimers()
    requestPodRejoin('ABCD', 'player-1', 'key-1')
    vi.advanceTimersByTime(61_000)
    expect(peekPodRejoinRequest()).toBeNull()
  })

  it('ignores garbage in storage', () => {
    localStorage.setItem('mtgdb:podRejoinAfterWindowSwitch', '{not json')
    expect(peekPodRejoinRequest()).toBeNull()
  })
})
