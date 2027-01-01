/**
 * Should I board? One sentence for the visitor, made of two questions:
 *
 *   the gate    may they board at all? It is about the way out, and it can be shut.
 *   the stand   is it a good moment? It is about the captain's price, and it never shuts anything.
 *
 * A fact that is missing is answered with "unknown", never with a yes.
 *
 * Pure: the same facts always give the same words.
 */
import type { VoyagePhase } from '@lastout/core'
import { EXIT_LIMIT, EXIT_TIGHT } from './money'
import { clock, minutes } from './words'

export type Kind = 'token' | 'stock'
export type Gate = 'open' | 'tight' | 'full' | 'soon' | 'horn' | 'ended' | 'unknown'
export type Stand = 'below' | 'near' | 'late' | 'far' | 'unknown'

/** Up to where a price counts as near the captain's, and as merely late. Shares above it. */
export const STANDS: Record<Kind, { near: number; late: number }> = {
  token: { near: 0.05, late: 0.15 },
  stock: { near: 0.015, late: 0.04 },
}

/** Nobody boards this close to the auto-horn, ms. */
export const LAST_CALL = 3 * 60_000

const known = (n: number | null): n is number => n !== null && Number.isFinite(n)

export function standOf(gain: number | null, kind: Kind): Stand {
  if (!known(gain)) return 'unknown'
  const { near, late } = STANDS[kind]
  return gain <= 0 ? 'below' : gain <= near ? 'near' : gain <= late ? 'late' : 'far'
}

export interface Exit {
  phase: VoyagePhase | null
  /** What everyone leaving at once would lose, percent; null until it is measured. */
  slippage: number | null
  /** ms to the auto-horn. */
  toHorn: number | null
  /** Whether the server takes passengers: it can close a ship for its capacity. */
  boardingOpen: boolean | null
}

export function gateOf({ phase, slippage, toHorn, boardingOpen }: Exit): Gate {
  if (phase === null) return 'unknown'
  if (phase === 'closed') return 'ended'
  if (phase !== 'active') return 'horn'
  if (boardingOpen === false || (known(slippage) && slippage > EXIT_LIMIT)) return 'full'
  if (known(toHorn) && toHorn <= LAST_CALL) return 'soon'
  if (boardingOpen === null || !known(slippage) || !known(toHorn)) return 'unknown'
  return slippage > EXIT_TIGHT ? 'tight' : 'open'
}

export const mayBoard = (gate: Gate) => gate === 'open' || gate === 'tight'

export interface Facts {
  gate: Gate
  stand: Stand
  /** Price against the captain's, a share; null when there is no price to compare. */
  gain: number | null
  slippage: number | null
  /** The crew's head start after the horn, seconds. */
  headstart: number
  /** ms to the auto-horn. */
  toHorn: number | null
}

export interface Verdict {
  title: string
  why: string
}

/** A price against the captain's, in running text. */
export function whereOf(gain: number, whom = 'the captain'): string {
  const off = Math.abs(gain * 100).toFixed(1)
  return off === '0.0' ? `same price as ${whom}` : `${off}% ${gain > 0 ? 'above' : 'below'} ${whom}`
}

function whyFull(slippage: number | null): string {
  // 100% is not a measured fall: it stands for a market that would not take the whole volume.
  if (known(slippage) && slippage >= 100) return 'The market would not take everyone selling at once right now.'
  if (known(slippage) && slippage > EXIT_LIMIT) return `If everyone left together now, it would cost them ${slippage.toFixed(1)}%.`
  return 'There is no room for everyone to leave at once.'
}

export function verdictOf({ gate, stand, gain, slippage, headstart, toHorn }: Facts): Verdict {
  switch (gate) {
    case 'ended':
      return { title: 'This voyage is over', why: 'Everyone is off, the captain last.' }
    case 'horn':
      return { title: 'Too late to board', why: 'The horn has sounded. From here on people can only leave.' }
    case 'full':
      return { title: 'The lifeboats are full', why: `${whyFull(slippage)} Boarding opens again when someone leaves.` }
    case 'soon': {
      const when = known(toHorn) ? `in ${clock(toHorn)}` : 'very soon'
      return { title: 'The horn is about to sound', why: `It sounds by itself ${when}, and then the crew has ${minutes(headstart)}. Too short to board.` }
    }
    case 'unknown':
      return { title: 'Not known yet', why: 'Some of what decides it has not been read, so this cannot say whether you may board.' }
  }
  const tight = gate === 'tight' && known(slippage) ? ` The way out is tight: if everyone left now, they would lose ${slippage.toFixed(1)}%.` : ''
  if (!known(gain) || stand === 'unknown') {
    return { title: 'Price not compared', why: `There is no price to set against the captain’s.${tight}` }
  }
  const where = whereOf(gain).replace(/^s/, 'S')
  switch (stand) {
    case 'below':
      return { title: where, why: `You would pay less than they did, so they have no reason to hurry.${tight}` }
    case 'near':
      return { title: where, why: `You would pay almost what they paid.${tight}` }
    case 'late':
      return { title: where, why: `Boarding is open, but you would be late. They are already up, so the horn may sound early.${tight}` }
    case 'far':
      return { title: where, why: `Boarding is open, but you would be very late. They can take a good profit now, so expect the horn soon.${tight}` }
  }
}

/** In the list, in two words or three. */
export const STAND_WORDS: Record<Stand, string> = { below: 'you pay less', near: 'near the captain', late: 'late', far: 'very late', unknown: 'no price' }
export const GATE_WORDS: Record<Gate, string> = { open: 'easy', tight: 'tight', full: 'closed', soon: 'closing', horn: 'horn', ended: 'over', unknown: 'unknown' }

/** Parts of the price dial: how wide each is, and where a gain stands on it, 0 to 1. */
export const GAIN_PARTS = [
  { share: 18, name: 'below' },
  { share: 24, name: 'near' },
  { share: 32, name: 'late' },
  { share: 26, name: 'very late' },
] as const

export function gainAt(gain: number, kind: Kind): number {
  const { near, late } = STANDS[kind]
  if (gain <= 0) return 0.18 * Math.max(0.12, 1 + gain / (near * 1.2))
  if (gain <= near) return 0.18 + (0.24 * gain) / near
  if (gain <= late) return 0.42 + (0.32 * (gain - near)) / (late - near)
  return Math.min(0.97, 0.74 + (0.26 * (gain - late)) / late)
}

/** Parts of the exit dial. Its end is the limit. */
export const EXIT_PARTS = [
  { share: EXIT_TIGHT, name: 'easy' },
  { share: EXIT_LIMIT - EXIT_TIGHT, name: `tight, closed at ${EXIT_LIMIT}%` },
] as const

export const exitAt = (slippage: number) => Math.min(1, slippage / EXIT_LIMIT)
