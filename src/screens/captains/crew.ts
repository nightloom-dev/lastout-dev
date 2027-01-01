/** What is known about a captain: what came of their voyages, and what they have at sea now. */
import { GENESIS } from '../../data/demo'
import type { Harbour } from '../../data/harbour'
import { mayBoard } from '../../data/verdict'
import { factsOf, stakeOf, standingOf, type PastVoyage, type Standing, type Voyage } from '../../data/voyage'

/** Finished voyages it takes before a number says anything about a captain. */
export const ENOUGH = 3

export interface Captain {
  who: string
  standing: Standing
  /** Finished voyages, latest first. */
  past: PastVoyage[]
  sea: Voyage[]
  /** Dollars of their own that are locked now. */
  locked: number
  /** Dollars of the people aboard now. */
  crew: number
}

export function captainOf({ world, atSea, now }: Harbour, who: string): Captain | null {
  const past = world.past.filter((p) => p.captain === who)
  const sea = atSea.filter((v) => v.captain === who)
  if (!past.length && !sea.length) return null
  return {
    who,
    standing: standingOf(past, who),
    past,
    sea,
    locked: sea.reduce((sum, v) => sum + stakeOf(v), 0),
    crew: sea.reduce((sum, v) => sum + factsOf(v, now).crewUsd, 0),
  }
}

export const ORDERS = [
  { id: 'made', name: 'Crews made' },
  { id: 'clean', name: 'Clean exits' },
  { id: 'locked', name: 'Locked now' },
] as const
export type Order = (typeof ORDERS)[number]['id']

/** Everybody who has sailed. A captain with too few voyages has no place among those who have enough. */
export function captainsOf(harbour: Harbour, order: Order): Captain[] {
  const names = new Set([...harbour.atSea, ...harbour.world.past].map((v) => v.captain))
  const all = [...names].map((who) => captainOf(harbour, who)!)
  const by = (c: Captain) => (order === 'locked' ? c.locked : order === 'made' ? c.standing.crewGain : c.standing.clean)
  return all.sort((a, b) => (order === 'locked' ? 0 : Number(a.standing.fresh) - Number(b.standing.fresh)) || by(b) - by(a))
}

/** The ship of theirs to board: open, cheap against their own price, easy to leave. */
export function bestOf(captain: Captain, now: number): Voyage | null {
  const rank = { below: 0, near: 1, late: 2, far: 3 }
  const open = captain.sea
    .map((v) => ({ v, f: factsOf(v, now) }))
    .filter(({ f }) => mayBoard(f.gate))
    .sort((a, b) => rank[a.f.stand] - rank[b.f.stand] || a.f.slippage - b.f.slippage)
  return open[0]?.v ?? null
}

export const isGenesis = (who: string) => who === GENESIS
