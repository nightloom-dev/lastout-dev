/**
 * One voyage on one dial. From 0, where nobody is bound by anything, to 1, where the
 * captain has gone. Everything the picture and the words say comes from here.
 */
import { PLACES } from '../../data/voyage'
import { clock, count, usd } from '../../data/words'

export type Moment = 'sea' | 'lock' | 'board' | 'horn' | 'crew' | 'captain'

interface Part {
  moment: Moment
  /** Where on the dial it begins. */
  from: number
  /** Where the handle goes when this part is picked. */
  at: number
  name: string
  /** Every way the headline may be broken, in capitals, and how it is read aloud. */
  splits: readonly (readonly string[])[]
  title: string
  text: string
}

export const PARTS: readonly Part[] = [
  {
    moment: 'sea',
    from: 0,
    at: 0,
    name: 'Open sea',
    splits: [['OPEN SEA']],
    title: 'Open sea',
    text: 'This is trading today. Somebody calls a coin, you follow, and a minute later they can sell it to you. You can’t see it coming.',
  },
  {
    moment: 'lock',
    from: 0.13,
    at: 0.19,
    name: 'Lock',
    splits: [['THE CAPTAIN LOCKS']],
    title: 'The captain locks',
    text: 'They buy with their own money, $10 to $500, and the coins go under a lock on Solana. From here on they can’t sell.',
  },
  {
    moment: 'board',
    from: 0.27,
    at: 0.4,
    name: 'Board',
    splits: [['YOU BOARD']],
    title: 'You board',
    text: 'From $1. You buy the same coin into your own wallet, and a window lights up. When the way out gets tight, boarding closes.',
  },
  {
    moment: 'horn',
    from: 0.56,
    at: 0.6,
    name: 'Horn',
    splits: [['THE HORN']],
    title: 'The horn',
    text: 'The captain has to sound it before they may sell. If they never do, it sounds by itself. Nobody can board any more.',
  },
  {
    moment: 'crew',
    from: 0.64,
    at: 0.78,
    name: 'Crew',
    splits: [['YOU GO FIRST']],
    title: 'You go first',
    text: 'The crew gets 1 to 10 minutes of its own. You sell whenever you like, and the captain can only watch.',
  },
  {
    moment: 'captain',
    from: 0.93,
    at: 1,
    name: 'Captain',
    splits: [['THE CAPTAIN LEAVES LAST']],
    title: 'The captain leaves last',
    text: 'Only now does the lock open. On every trade their crew made, 80% of our fee goes to the captain’s virtual card.',
  },
]

const between = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)))
const fromOf = (moment: Moment) => PARTS.find((p) => p.moment === moment)!.from

/** Share of the places this crew takes. */
export const FULL = 0.43
/** Seconds of headstart in the story. */
export const HEADSTART = 120

export interface Told {
  part: Part
  locked: boolean
  dark: boolean
  /** Share of windows lit. */
  fill: number
  aboard: number
  you: boolean
  forsaken: boolean
  /** Share of the headstart that is left, 1 before the horn. */
  left: number
  /** What the dial says next to its name. */
  says: string
}

/** What is true at one place of the dial. */
export function toldAt(v: number, stakeUsd: number): Told {
  const part = PARTS.findLast((p) => v >= p.from) ?? PARTS[0]
  const [board, horn, crew, captain] = [fromOf('board'), fromOf('horn'), fromOf('crew'), fromOf('captain')]
  const going = between(v, crew, captain - 0.02)
  const fill = FULL * (v < crew ? between(v, board + 0.01, horn - 0.02) : 1 - going)
  const aboard = Math.round(fill * PLACES)
  const left = 1 - going
  const time = clock(left * HEADSTART * 1000)
  const says: Record<Moment, string> = {
    sea: 'nothing is locked',
    lock: `${usd(stakeUsd)} locked`,
    board: `${aboard} of ${PLACES} places taken`,
    horn: `${time} to leave, ${aboard} aboard`,
    crew: `${time} left, ${aboard} aboard`,
    captain: v < 0.985 ? 'the crew is off' : 'the captain is off',
  }
  return {
    part,
    locked: v >= fromOf('lock'),
    dark: v >= horn,
    fill,
    aboard,
    you: v >= board && going < 0.1,
    forsaken: v >= 0.985,
    left,
    says: says[part.moment],
  }
}

/** How the captain pulls: how far out of the lock each time, and the share of the time it takes. Then the hull shuts. */
export const TUGS = [
  [0.5, 0.34],
  [0.34, 0.18],
  [1, 0.48],
] as const
/** The share of its paint the hull loses when it is pulled the furthest. */
export const LOOSE = 0.44

/** When nobody touches the dial it turns itself once: seconds, and where it is by then. */
const TURNS = [
  [0, 0],
  [2.2, 0],
  [2.5, 0.19],
  [6, 0.19],
  [6.3, 0.27],
  [10.4, 0.55],
  [10.7, 0.6],
  [13.4, 0.6],
  [13.7, 0.64],
  [18.6, 0.92],
  [19.6, 0.95],
  [20.6, 1],
] as const

export const LENGTH = TURNS[TURNS.length - 1][0]

export function dialAt(seconds: number): number {
  const i = TURNS.findIndex(([t]) => t > seconds)
  if (i < 0) return 1
  if (i === 0) return 0
  const [[t0, a], [t1, b]] = [TURNS[i - 1], TURNS[i]]
  return a + (b - a) * between(seconds, t0, t1)
}

/** How long the boarded crew is, in words. Said when the picture can't be seen. */
export const describe = (t: Told) =>
  !t.locked
    ? 'Black and white stripes that run. No ship can be made out.'
    : `A painted ship${t.dark ? ' at night' : ''}. ${t.aboard ? `${count(t.aboard, 'window is', 'windows are')} lit` : 'No crew is aboard'}, the captain’s is ${t.forsaken ? 'out' : 'on'}.`
