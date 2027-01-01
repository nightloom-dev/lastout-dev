/**
 * Should I board? One sentence for the visitor, made of two questions:
 *
 *   the gate    may they board at all? It is about the way out, and it can be shut.
 *   the stand   is it a good moment? It is about the captain's price, and it never shuts anything.
 *
 * Pure: the same facts always give the same words.
 */
import { EXIT_LIMIT, EXIT_TIGHT } from './money'
import { clock, minutes } from './words'

export type Kind = 'token' | 'stock'
export type Gate = 'open' | 'tight' | 'full' | 'soon' | 'horn' | 'ended'
export type Stand = 'below' | 'near' | 'late' | 'far'
export type Phase = 'active' | 'evacuation' | 'released' | 'ended'

/** Up to where a price counts as near the captain's, and as merely late. Shares above it. */
export const STANDS: Record<Kind, { near: number; late: number }> = {
  token: { near: 0.05, late: 0.15 },
  stock: { near: 0.015, late: 0.04 },
}

/** Nobody boards this close to the auto-horn, ms. */
export const LAST_CALL = 3 * 60_000

export function standOf(gain: number, kind: Kind): Stand {
  const { near, late } = STANDS[kind]
  return gain <= 0 ? 'below' : gain <= near ? 'near' : gain <= late ? 'late' : 'far'
}

export function gateOf(phase: Phase, slippage: number, toHorn: number): Gate {
  if (phase === 'ended') return 'ended'
  if (phase !== 'active') return 'horn'
  if (slippage >= EXIT_LIMIT) return 'full'
  if (toHorn <= LAST_CALL) return 'soon'
  return slippage >= EXIT_TIGHT ? 'tight' : 'open'
}

export const mayBoard = (gate: Gate) => gate === 'open' || gate === 'tight'

export interface Facts {
  gate: Gate
  stand: Stand
  /** Price against the captain's, a share. */
  gain: number
  slippage: number
  headstart: number
  /** ms to the auto-horn. */
  toHorn: number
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

export function verdictOf({ gate, stand, gain, slippage, headstart, toHorn }: Facts): Verdict {
  const where = whereOf(gain).replace(/^s/, 'S')
  switch (gate) {
    case 'ended':
      return { title: 'This voyage is over', why: 'Everyone is off, the captain last.' }
    case 'horn':
      return { title: 'Too late to board', why: 'The horn has sounded. From here on people can only leave.' }
    case 'full':
      return { title: 'The lifeboats are full', why: `If everyone left together now, it would cost them ${slippage.toFixed(1)}%. Boarding opens again when someone leaves.` }
    case 'soon':
      return { title: 'The horn is about to sound', why: `It sounds by itself in ${clock(toHorn)}, and then the crew has ${minutes(headstart)}. Too short to board.` }
  }
  const tight = gate === 'tight' ? ` The way out is tight: if everyone left now, they would lose ${slippage.toFixed(1)}%.` : ''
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
export const STAND_WORDS: Record<Stand, string> = { below: 'you pay less', near: 'near the captain', late: 'late', far: 'very late' }
export const GATE_WORDS: Record<Gate, string> = { open: 'easy', tight: 'tight', full: 'closed', soon: 'closing', horn: 'horn', ended: 'over' }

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
