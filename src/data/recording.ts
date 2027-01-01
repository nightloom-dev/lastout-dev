/**
 * Horn Replay. Takes one finished voyage from the record and lets its horn sound
 * again, two minutes in ten seconds. The prices at the end are the ones on record:
 * the replay is scaled until the crew's average and the captain's price agree.
 */
import { rngFrom } from '../engine/random'
import { demoAddress, LISTINGS } from './demo'
import { Market, MINUTE } from './market'
import { captainCut } from './money'
import { board, coinsFor, crewExit, evacuate, hornEnds, leave, PLACES, release, sound, worthOf, type PastVoyage, type Voyage } from './voyage'

/** The seat we lend to whoever watches. It is not part of the record. */
export const LENT = 'lent'
export const LENT_USD = 25
/** Seconds: the night comes, the clock runs, and then the captain goes. */
export const REEL = { night: 1.3, clock: 11 } as const

function build(past: PastVoyage, scale: number, seat: boolean): Voyage {
  const listing = LISTINGS.find((l) => l.symbol === past.symbol)!
  const atHorn = past.crewExit * scale
  const openedMin = 148
  const market = new Market({ ...listing, symbol: `${past.symbol}/${past.address}`, price: atHorn, day: atHorn / past.entry - 1 + 0.012 }, [{ ago: openedMin, price: past.entry }], past.hornAt)
  const rng = rngFrom(`recording/${past.address}`)
  // Money aboard, shared out so that it adds up to what is on record.
  const parts = Array.from({ length: past.wallets }, () => rng.pick([5, 10, 10, 20, 25, 25, 50, 50, 75, 100]))
  const unit = past.crewUsd / parts.reduce((a, b) => a + b, 0)
  const berth = Math.max(5, Math.round(past.crewUsd / 90 / 5) * 5)
  const openedAt = past.hornAt - openedMin * MINUTE
  const v: Voyage = {
    address: past.address,
    market,
    symbol: past.symbol,
    kind: past.kind,
    captain: past.captain,
    stakes: [{ at: openedAt, usd: past.stakeUsd, coins: coinsFor(past.stakeUsd, past.entry), price: past.entry }],
    looseCoins: 0,
    capacityUsd: berth * PLACES,
    headstart: past.headstart,
    openedAt,
    autoHornAt: past.hornAt + 41 * MINUTE,
    hornAt: null,
    hornBy: null,
    seats: parts.map((part, n) => {
      const usd = Math.round(part * unit)
      const price = past.crewEntry * (1 + rng.range(-0.012, 0.012))
      return { wallet: demoAddress(`${past.address}/${n}`), usd, coins: coinsFor(usd, price), places: Math.max(1, Math.round(usd / berth)), at: openedAt + rng.range(2, openedMin - 6) * MINUTE, price }
    }),
    leaving: [],
    end: null,
    frame: MINUTE,
    bustle: { every: Infinity, until: 0 },
  }
  if (seat) {
    const own = board(v, LENT, LENT_USD, past.hornAt - 31 * MINUTE)
    own.price = past.crewEntry
    own.coins = coinsFor(LENT_USD, past.crewEntry)
  }
  return v
}

/** What the record would say if the horn sounded at this price. */
function rehearse(past: PastVoyage, scale: number): number {
  const v = build(past, scale, false)
  sound(v, 'captain', past.hornAt, new Set())
  evacuate(v, hornEnds(v))
  return crewExit(v) ?? past.crewExit
}

export class Recording {
  readonly voyage: Voyage
  private readonly start: number

  constructor(
    readonly past: PastVoyage,
    /** Lend a seat to whoever watches. Without it this is the ship as it came home. */
    lend = true,
  ) {
    this.start = past.hornAt
    this.voyage = build(past, past.crewExit / rehearse(past, 1), lend)
  }

  /** A finished voyage as it lies in the harbour now. */
  static home(past: PastVoyage): Voyage {
    const reel = new Recording(past, false)
    reel.play(3600)
    return reel.voyage
  }

  /** The hour on the ship, so many seconds into the replay. */
  at(seconds: number): number {
    const share = Math.min(1, Math.max(0, (seconds - REEL.night) / REEL.clock))
    return this.start + share * this.past.headstart * 1000 + Math.max(0, seconds - REEL.night - REEL.clock) * 1000
  }

  /** Let happen what has happened by then. */
  play(seconds: number): number {
    const now = this.at(seconds)
    const v = this.voyage
    if (v.hornAt === null) sound(v, 'captain', this.start, new Set([LENT]))
    evacuate(v, now)
    // Half a second later, so that the clock is seen to say 0:00.
    if (!v.end && seconds > REEL.night + REEL.clock + 0.5) {
      release(v, hornEnds(v))
      v.end = { at: hornEnds(v), crewExit: this.past.crewExit, captainExit: this.past.captainExit }
    }
    return now
  }

  leave(seconds: number): number {
    return leave(this.voyage, LENT, this.at(seconds))
  }

  /** What the lent seat is worth, out of the crew's account. */
  get worth(): number {
    const own = this.voyage.seats.find((s) => s.wallet === LENT)!
    return own.out?.usd ?? worthOf(own.coins, this.voyage.market.price)
  }

  /** What the captain earned on the whole voyage. */
  get fee(): number {
    const { crewUsd, crewExit: out, crewEntry } = this.past
    return captainCut(crewUsd * (1 + out / crewEntry))
  }
}
