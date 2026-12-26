import { useEffect, useState } from 'react'

// The editors already replace a draft on each edit. Keep a bounded list of those immutable
// drafts. Returning to the saved definition removes the draft and its dirty marker.
export function useDraftHistory<T extends object>(
  saved: T | undefined, draft: T | undefined, apply: (value: T | undefined) => void, enabled = true
): { onUndo?: () => void; onRedo?: () => void } {
  const [history, setHistory] = useState(() => ({
    saved, draft, past: [] as (T | undefined)[], future: [] as (T | undefined)[]
  }))
  useEffect(() => {
    setHistory(h => {
      if (h.saved !== saved || !enabled) return { saved, draft, past: [], future: [] }
      if (h.draft === draft) return h
      if (!draft) return { saved, draft, past: [], future: [] }
      return { saved, draft, past: [...h.past.slice(-49), h.draft], future: [] }
    })
  }, [saved, draft, enabled])
  const move = (direction: 'past' | 'future'): void => {
    if (!enabled || !history[direction].length || history.draft !== draft || history.saved !== saved) return
    const opposite = direction === 'past' ? 'future' : 'past'
    const target = history[direction].at(-1)
    setHistory({ ...history, draft: target, [direction]: history[direction].slice(0, -1),
      [opposite]: [...history[opposite], draft] })
    apply(target)
  }
  return {
    onUndo: enabled && history.past.length ? () => move('past') : undefined,
    onRedo: enabled && history.future.length ? () => move('future') : undefined
  }
}
