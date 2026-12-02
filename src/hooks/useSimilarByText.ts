import { useEffect, useState } from 'react'
import { findSimilarByText, type TextMatch } from '../engine/similarText'
import { hasCachedCardText, loadCardTextIndex } from '../storage/cardTextIndex'

/** Matches past this are barely related; it's also what a non-default sort loads in one go. */
export const SIMILAR_POOL_SIZE = 600

export type SimilarByTextState = {
  /** 'downloading': the card text isn't on this computer yet (first time, ~25 MB). */
  status: 'idle' | 'downloading' | 'loading' | 'ready' | 'error'
  matches: TextMatch[]
}

/**
 * Cards whose rules text does what this one's does (engine/similarText.ts) — the right-click
 * panel's "Similar cards" tab. Idle until `enabled`, so the one-time card text download only
 * happens for someone who actually opens that tab.
 */
export function useSimilarByText(oracleId: string | null, enabled: boolean): SimilarByTextState {
  const [state, setState] = useState<SimilarByTextState>({ status: 'idle', matches: [] })

  useEffect(() => {
    if (!enabled || !oracleId) {
      setState({ status: 'idle', matches: [] })
      return
    }
    let cancelled = false
    setState({ status: 'loading', matches: [] })
    void hasCachedCardText().then((cached) => {
      if (!cancelled && !cached) setState({ status: 'downloading', matches: [] })
    })
    loadCardTextIndex().then(
      (index) => {
        // The whole pool the tab can scroll through; card data is still fetched a page at a time.
        if (!cancelled) setState({ status: 'ready', matches: findSimilarByText(index, oracleId, SIMILAR_POOL_SIZE) })
      },
      () => {
        if (!cancelled) setState({ status: 'error', matches: [] })
      },
    )
    return () => {
      cancelled = true
    }
  }, [oracleId, enabled])

  return state
}
