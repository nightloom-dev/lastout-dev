/**
 * How fast stripes may run. One set of numbers for every stage, because a stripe
 * passing a point is one flash and the quickest zones take two per turn of the
 * pattern. No second may hold more than three, the stop at the end included:
 * test/motion.test.ts.
 */

/** Turns of the pattern per second. */
export const RUN = { first: 0.42, open: 0.13, betrayal: 0.95 } as const
/** How long the stripes take to stand, ms, and how much faster when changing ships. */
export const STOP = { ms: 900, brisk: 0.86 } as const
/** How long the captain pulls before the hull shuts, ms. */
export const PULL = 985
/** The whole turn the stripes glide on to when they stop. */
export const glideTo = (phase: number) => Math.ceil(phase + 0.3)
/** The whole turn they are thrown back to when the hull shuts: the nearest one. */
export const slamTo = (phase: number) => Math.round(phase)

/** How far the paint has run, ship units: past the bow, and not started. */
export const PAINTED = 1500
export const BARE = -400

/**
 * The horn on the landing. There is no sound, so it is seen: night runs out of the
 * funnel in rings until they meet. How long that takes, s, and how many rings pass
 * a point meanwhile.
 */
export const BLAST = { seconds: 1.7, turns: 1.2 } as const
/** Day comes back the same way, out of the visitor's window. */
export const BREAK = { seconds: 1.9, turns: 1.2 } as const
