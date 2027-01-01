/**
 * The community vote of the Vibed hackathon.
 *
 * It is cast on their page, not on ours, and we cannot see it from here.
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
