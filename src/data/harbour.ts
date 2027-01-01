/**
 * The harbour: the one place every screen reads from. It keeps the demo world,
 * moves it once a second and remembers what the visitor did.
 */
import { useSyncExternalStore } from 'react'
import { keep, onKept, readKept } from './keep'
import { mayBoard } from './verdict'
import { factsOf, positionOf, type Position, type Voyage } from './voyage'
import { World, type Action, type Fees, type Purse } from './world'

interface Kept {
  v: 1
  epoch: number
  log: Action[]
}

const MINUTE = 60_000
/** A sea nobody touched starts over after this long, and one somebody traded on, much later. */
const LIFE = { calm: 20 * MINUTE, touched: 180 * MINUTE } as const

/** Is a sea that was kept still worth going back to? */
export function stillFresh({ epoch, log }: Kept, now: number): boolean {
  if (epoch > now) return false
  const last = log.reduce((at, a) => (a.do === 'hello' ? at : Math.max(at, a.at)), 0)
  return last ? now - last < LIFE.touched && now - epoch < 24 * 60 * MINUTE : now - epoch < LIFE.calm
}

type Doing = Action extends infer A ? (A extends Action ? Omit<A, 'who' | 'at'> : never) : never

export class Harbour {
  world: World
  /** Address of the connected wallet. */
  me: string | null = null
  now: number
  private log: Action[] = []
  private version = 0
  private readonly listeners = new Set<() => void>()
  private timer = 0

  constructor(now = Date.now()) {
    this.now = now
    this.world = new World(now)
  }

  // ---------------------------------------------------------------- what is kept

  /** Go back to the sea this browser remembers, if there is one and it is not too old. */
  recall(now = Date.now()) {
    const kept = readKept<Kept>('sea')
    if (!kept || kept.v !== 1 || !Array.isArray(kept.log) || !stillFresh(kept, now)) return
    this.now = now
    this.world = new World(kept.epoch)
    this.log = []
    for (const action of kept.log) if (this.world.act(action)) this.log.push(action)
    this.world.advance(now)
    this.changed()
  }

  /** Everything from the beginning. The wallet stays connected. */
  startOver(now = Date.now()) {
    this.now = now
    this.world = new World(now)
    this.log = []
    if (this.me) this.does({ do: 'hello' })
    else this.save()
    this.changed()
  }

  private save() {
    keep('sea', { v: 1, epoch: this.world.epoch, log: this.log } satisfies Kept)
  }

  // ------------------------------------------------------------------- the clock

  /** Start the clock. Call the result to stop it. */
  run(): () => void {
    this.recall()
    const beat = () => this.tick()
    this.timer = window.setInterval(beat, 1000)
    const stop = onKept('sea', () => this.recall())
    // A tab that was asleep catches up at once.
    document.addEventListener('visibilitychange', beat)
    return () => {
      clearInterval(this.timer)
      document.removeEventListener('visibilitychange', beat)
      stop()
    }
  }

  tick(now = Date.now()) {
    this.now = now
    this.world.advance(now)
    this.changed()
  }

  // ------------------------------------------------------------------ the visitor

  /** A wallet was connected, or nobody is there any more. */
  greet(address: string | null) {
    this.me = address
    if (address && !this.log.some((a) => a.do === 'hello' && a.who === address)) this.does({ do: 'hello' })
    this.changed()
  }

  /** Do something as the visitor. False when the rules did not allow it. */
  does(doing: Doing, now = Date.now()): boolean {
    this.now = now
    const action = { ...doing, who: this.me ?? '', at: now } as Action
    const done = this.world.act(action)
    if (done) {
      this.log.push(action)
      this.save()
    }
    this.changed()
    return done
  }

  get fleet(): readonly Voyage[] {
    return this.world.fleet
  }

  get purse(): Purse | null {
    return this.me ? this.world.purse(this.me) : null
  }

  get fees(): Fees | null {
    return this.me ? this.world.fees(this.me) : null
  }

  /** Ships the visitor has coins on, the most urgent first. */
  get aboard(): { voyage: Voyage; position: Position }[] {
    const out = []
    for (const voyage of this.fleet) {
      const position = positionOf(voyage, this.me)
      if (position) out.push({ voyage, position })
    }
    const due = (v: Voyage) => (v.hornAt === null ? v.autoHornAt : v.hornAt - 1e12)
    return out.sort((a, b) => due(a.voyage) - due(b.voyage))
  }

  /** Ships the visitor is the captain of. */
  get commands(): Voyage[] {
    return this.me ? this.fleet.filter((v) => v.captain === this.me) : []
  }

  get atSea(): Voyage[] {
    return this.fleet.filter((v) => !v.end)
  }

  /** The ship a visitor sees first. */
  get flagship(): Voyage {
    const open = this.atSea.filter((v) => mayBoard(factsOf(v, this.now).gate))
    return open.find((v) => v.captain !== this.me) ?? open[0] ?? this.atSea[0] ?? this.fleet[0]
  }

  /** Another ship worth a look: open, cheap against its captain, easy to leave. */
  another(than: string): Voyage | null {
    const rank = { below: 0, near: 1, late: 2, far: 3 }
    const open = this.atSea
      .filter((v) => v.address !== than && v.captain !== this.me)
      .map((v) => ({ v, f: factsOf(v, this.now) }))
      .filter(({ f }) => mayBoard(f.gate))
      .sort((a, b) => rank[a.f.stand] - rank[b.f.stand] || a.f.slippage - b.f.slippage)
    return open[0]?.v ?? null
  }

  // ------------------------------------------------------------------- listeners

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  snapshot = () => this.version

  private changed() {
    this.version++
    for (const fn of this.listeners) fn()
  }
}

export const harbour = new Harbour()

/** Read the harbour and follow it. */
export function useHarbour(): Harbour {
  useSyncExternalStore(harbour.subscribe, harbour.snapshot)
  return harbour
}
