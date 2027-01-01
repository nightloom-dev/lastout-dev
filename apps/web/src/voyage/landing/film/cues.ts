/**
 * What plays by itself.
 *
 * Scrolling moves the camera and nothing else. What happens on the way has a time
 * of its own. It starts when its scene has filled the screen and has been looked
 * at for a moment, or at once if the visitor is already scrolling on. Then it
 * plays to its end, whatever the hand does. Seen from above a scene it has not
 * happened yet, seen from below it is over.
 */
import { HEADSTART_SECS } from '@lastout/core'
import { BLAST, BREAK } from '../../../shared/dazzle/stage/pace'

/** A part of the page, css px from the top of the document. */
export interface Span {
  top: number
  height: number
}

/** Where the visitor is, as a scene sees it. */
export interface Stand {
  /** Out of sight: still to come, or gone by. */
  away: 'ahead' | 'behind' | null
  /** It fills the screen. */
  whole: boolean
  /** How much of its stay has been scrolled by: 0 when it has just filled the screen, 1 when it starts to leave. */
  held: number
}

/** early: how much of the screen may still be missing when a scene counts as whole. */
export function standAt(y: number, span: Span, height: number, early = 0): Stand {
  const into = y - span.top
  return {
    away: into <= -height ? 'ahead' : into >= span.height ? 'behind' : null,
    whole: into >= -early * height,
    held: into / Math.max(1, span.height - height),
  }
}

/** Scrolled this far through a scene, nobody is waiting for it any more. */
const PUSH = 0.3

export class Scene {
  /** Seconds since it was first seen whole, the wait included. */
  t = 0

  constructor(
    /** How long it is only looked at. */
    readonly wait: number,
    /** When it is over. */
    readonly end: number,
  ) {}

  get started(): boolean {
    return this.t >= this.wait
  }

  get playing(): boolean {
    return this.started && this.t < this.end
  }

  /** How much of it has been played, the wait left out. */
  get share(): number {
    return Math.min(1, Math.max(0, (this.t - this.wait) / (this.end - this.wait)))
  }

  /** dt in seconds. Without motion it is 0: then only the hand starts a scene. */
  step(dt: number, at: Stand) {
    if (at.away) this.t = at.away === 'ahead' ? 0 : this.end
    else if (this.started) this.t = Math.min(this.end, this.t + dt)
    else if (at.held >= PUSH) this.t = this.wait
    else this.t = at.whole ? this.t + dt : 0
  }
}

/** The queue: how long the old order stands, and how long the two take to change places, s. */
export const SWAP = { wait: 1.5, takes: 1.15 } as const
/** The card: the wall of stripes stands a moment, then it is cut, s. */
export const CUT = { wait: 0.45, takes: 1.6 } as const

const DARK = 1.5 + BLAST.seconds
/** The horn, seconds from the moment its scene is on the screen. */
export const HORN = {
  /** It sounds, and night runs out of it. */
  blast: 1.5,
  /** It is dark and the clock starts. */
  go: DARK,
  /** 0:00. */
  zero: DARK + 10,
  /** The captain may leave, and the camera comes up to their window. */
  alone: DARK + 10.6,
  /** It goes dark. */
  leaves: DARK + 14,
  out: DARK + 14.6,
} as const

/** The vote brings the day back. Seconds from the moment it is in. */
export const DAWN = {
  /** The visitor's window lights up, */
  window: [0.4, 0.95],
  /** and the day runs out of it. */
  light: [1, 1 + BREAK.seconds],
  /** The others row home and climb aboard. */
  home: [1.7, 4.7],
  sun: [2.3, 4.9],
  captain: 5,
  end: 5.4,
} as const

/** The horn in five acts: before it, night falling, the headstart, the captain alone, nobody. */
export type Act = 'day' | 'dusk' | 'headstart' | 'alone' | 'out'

export function actAt(t: number): Act {
  return t < HORN.blast ? 'day' : t < HORN.go ? 'dusk' : t < HORN.alone ? 'headstart' : t < HORN.out ? 'alone' : 'out'
}

/** What the crew gets at the least, s. */
export const HEADSTART = HEADSTART_SECS.min
/** The end of it, s, is counted one by one and gets this much of the time on the screen. */
const LAST = { seconds: 10, share: 0.32 } as const

/** What is left of the headstart when a share of its time on the screen has gone. Most of it flies, the last seconds do not. */
export function leftAt(share: number): number {
  const turn = 1 - LAST.share
  if (share >= 1) return 0
  return share < turn ? HEADSTART + ((LAST.seconds - HEADSTART) * share) / turn : (LAST.seconds * (1 - share)) / LAST.share
}

/** What the clock says. It ticks: by tens, then by ones. */
export function ticks(left: number): number {
  const step = left > LAST.seconds + 1e-6 ? 10 : 1
  return Math.max(0, Math.ceil(left / step - 1e-6) * step)
}
