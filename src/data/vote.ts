/**
 * The community vote of the Vibed hackathon.
 *
 * It is cast on their page, not on ours, and we cannot see it from here. So the
 * landing opens the list, and asks when the visitor comes back.
 */

export const LIST = 'https://vibed.cards/hackathon#projects'
/** Building, entries and votes all end together. */
export const CLOSES = Date.UTC(2027, 0, 7, 23, 59, 59)

const HOUR = 3_600_000
const DAY = 24 * HOUR

export interface Poll {
  open: boolean
  /** "5 days", "31 hours", "12 minutes". */
  left: string
  /** Share of the last week that is left, 0 to 1. Sets the width of the letters. */
  share: number
}

export function pollAt(now: number): Poll {
  const left = CLOSES - now
  if (left <= 0) return { open: false, left: '', share: 0 }
  const share = Math.min(1, left / (7 * DAY))
  if (left >= 2 * DAY) return { open: true, left: `${Math.floor(left / DAY)} days`, share }
  if (left >= 2 * HOUR) return { open: true, left: `${Math.floor(left / HOUR)} hours`, share }
  const minutes = Math.max(1, Math.floor(left / 60_000))
  return { open: true, left: `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`, share }
}

/** The visitor came from the list: our link there says so. The way to vote is back. */
export function cameFromList(search: string): boolean {
  return new URLSearchParams(search).get('from') === 'list'
}

/** nothing yet, has been sent to the list, says the arrow is green */
export type Ballot = 'none' | 'asked' | 'cast'

const KEY = 'lastout.ballot'

export function readBallot(): Ballot {
  try {
    const kept = window.localStorage.getItem(KEY)
    return kept === 'asked' || kept === 'cast' ? kept : 'none'
  } catch {
    // Some frames have no storage. Then we just do not remember.
    return 'none'
  }
}

export function keepBallot(value: Ballot) {
  try {
    if (value === 'none') window.localStorage.removeItem(KEY)
    else window.localStorage.setItem(KEY, value)
  } catch {
    // See above.
  }
}
