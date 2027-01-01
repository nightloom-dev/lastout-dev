/**
 * The picture of a voyage. The ship stands on the price, the captain's price runs
 * on under it, and the sun goes down toward the auto-horn. When the horn sounds,
 * night comes out of the funnel in rings, and day comes back out of a window.
 *
 * Prices come once a second and the water glides after them. What has to stand
 * next to the picture, like the two price plates, is told where to be through
 * custom properties of the host element.
 */
import type { Candle } from '../data/market'
import { candlesOf } from '../data/market'
import { entryOf, positionOf, type Voyage } from '../data/voyage'
import { between, see, type Lens } from '../film/lens'
import { WHISTLE } from '../film/solid'
import type { Water } from './aboard'
import { EYE, HEADING, Hull } from './hull'
import { BARE, BLAST, BREAK, glideTo, PAINTED, PULL, RUN, slamTo, STOP } from './pace'
import { easeIn, easeInOut, easeOut, linear, slam } from './tween'
import { paintWake, rangeOf, yOf, type ChartBox, type WakeShot } from './wake'

/** The picture as it is laid out now, css px. */
export interface Room {
  width: number
  height: number
  box: ChartBox
  /** The pier is at the bottom, not at the side. */
  phone: boolean
  /** There is room under the candles for who boarded and when. */
  crew: boolean
  /** How far the bow may lean over the pier. */
  over: number
  /** The mast stays under this line, px from the top: on a phone there are words above it. */
  sky: number
}

/** What the picture is of. A replay has its own clock and its own seat. */
export interface Look {
  voyage: Voyage
  me: string | null
  frame: number
  now: () => number
}

export interface Reading {
  x: number
  candle: Candle
  /** Against the captain's price, a share. Null before they came. */
  gain: number | null
}

export interface StageEvents {
  /** The hull has just shut on the captain. */
  slam: () => void
  /** Night is complete, or day is about to come. The page changes its own colours then. */
  dark: (on: boolean) => void
}

const unit = (t: number) => Math.min(1, Math.max(0, t))

/** Px per ship unit at the distance of the camera: as large as the width and the sky allow. */
function dayScale({ width, box, phone, sky }: Room): number {
  return Math.min(width / (phone ? 650 : 880), (box.top - sky) / 411)
}

export class Stage extends Hull {
  private room: Room | null = null
  private look: Look | null = null
  private ctx: CanvasRenderingContext2D
  private scale: [number, number] = [0, 1]
  private price = 0
  private candles: Candle[] = []
  private candlesFor = ''
  private hover: number | null = null
  private painted = ''
  private told = ''
  private dawning = false
  private entering = false

  constructor(
    ship: HTMLCanvasElement,
    private readonly wake: HTMLCanvasElement,
    private readonly host: HTMLElement,
    private readonly on: StageEvents,
    still: boolean,
  ) {
    super(ship, still)
    this.ctx = wake.getContext('2d')!
  }

  layout(room: Room) {
    this.room = room
    this.candlesFor = ''
    this.painted = ''
    this.quiet = 0
  }

  // --------------------------------------------------------------- directions

  /**
   * Show a voyage. Another one takes the place of the one before. The first one
   * sails in bare and gets its paint, or is simply there when asked to be.
   */
  show(look: Look, night: boolean, enter = true) {
    const before = this.look
    const same = before?.voyage.address === look.voyage.address
    this.look = look
    if (same) {
      this.candlesFor = ''
      return
    }
    const take = ++this.take
    this.dawning = false
    const arrive = () => {
      this.become(look.voyage.address)
      this.aboard.captain = !look.voyage.end
      this.aboard.follow(look.voyage.seats, look.me, this.time, null)
      this.cut()
    }
    const rest = { free: 0, phase: 0, sweep: PAINTED, shove: 0, heave: 0, shift: 0 }
    this.speed = 0
    if (!this.moves || night || this.v.night > 0 || (before && look.voyage.end)) {
      arrive()
      this.tween.set({ ...rest, night: night ? 1 : 0, glide: night ? 1 : 0 })
      return
    }
    if (!before) {
      arrive()
      if (look.voyage.end || !enter) this.tween.set(rest)
      else void this.enter(take)
      return
    }
    void this.pass(take, arrive, rest)
  }

  /** Stripes run, then they stand, and the paint runs over the hull. */
  private async enter(take: number) {
    const { tween, v } = this
    this.entering = true
    tween.set({ free: 1, phase: 0.3, sweep: BARE, shift: 0, shove: 0, heave: 0, night: 0, glide: 0 })
    this.speed = RUN.first
    await this.wait(260)
    if (take !== this.take) return
    this.speed = 0
    void tween.to({ phase: glideTo(v.phase), free: 0 }, STOP.ms, easeOut)
    await tween.to({ sweep: PAINTED }, 1250, easeInOut, 620)
    if (take !== this.take) return
    tween.set({ phase: 0 })
    this.entering = false
  }

  /** One ship sails on behind the pier and another one comes in after it. */
  private async pass(take: number, arrive: () => void, rest: Partial<typeof this.v>) {
    const { tween } = this
    const far = this.room!.width
    this.entering = false
    tween.set({ free: 0, phase: 0, sweep: PAINTED, shove: 0, heave: 0 })
    await tween.to({ shift: far * 0.85 }, 420, easeIn)
    if (take !== this.take) return
    arrive()
    tween.set({ ...rest, shift: -far * 0.9 })
    await tween.to({ shift: 0 }, 760, easeOut)
  }

  /** The captain tries to take their money out. The program says no. */
  async refuse() {
    if (!this.moves) {
      this.on.slam()
      return
    }
    const take = ++this.take
    const { tween, v } = this
    this.entering = false
    tween.set({ free: 0, phase: 0, sweep: PAINTED, shove: 0, heave: 0, shift: 0 })
    this.speed = RUN.betrayal
    void tween.to({ free: 1 }, 700, easeIn)
    void tween.to({ sweep: BARE }, 820, easeInOut)
    void tween.to({ shove: 1 }, PULL, easeIn)
    await this.wait(PULL)
    if (take !== this.take) return
    this.speed = 0
    void tween.to({ phase: slamTo(v.phase), free: 0 }, 90, linear)
    void tween.to({ sweep: PAINTED }, 130, linear)
    void tween.to({ shove: 0 }, 900, slam)
    v.heave = -5
    void tween.to({ heave: 0 }, 1100, slam)
    this.on.slam()
    await this.wait(1100)
    if (take === this.take) tween.set({ phase: 0 })
  }

  /** The horn. Night runs out of the funnel in rings until they meet. */
  async nightfall() {
    const take = ++this.take
    const { tween, v } = this
    this.speed = 0
    this.entering = false
    this.dawning = false
    tween.set({ free: 0, phase: 0, sweep: PAINTED, shove: 0, shift: 0 })
    if (!this.moves) {
      tween.set({ night: 1, glide: 1 })
      this.on.dark(true)
      return
    }
    v.heave = -4
    void tween.to({ heave: 0 }, 1300, slam)
    void tween.to({ glide: 1 }, BLAST.seconds * 1000, easeInOut)
    await tween.to({ night: 1 }, (1 - v.night) * BLAST.seconds * 1000, linear)
    if (take === this.take) this.on.dark(true)
  }

  /** Day comes back out of the visitor's window, or the captain's. Shows the ship it is day for. */
  async dawn(look: Look) {
    const take = ++this.take
    const { tween, v } = this
    this.dawning = true
    this.look = look
    this.become(look.voyage.address)
    this.aboard.moveTo(look.voyage.address)
    this.aboard.captain = !look.voyage.end
    this.aboard.follow(look.voyage.seats, look.me, this.time, null)
    this.cut()
    tween.set({ sweep: PAINTED, free: 0, phase: 0, heave: 0, shove: 0, shift: 0 })
    this.on.dark(false)
    if (!this.moves) {
      tween.set({ night: 0, glide: 0 })
      return
    }
    void tween.to({ glide: 0 }, BREAK.seconds * 1000, easeInOut)
    await tween.to({ night: 0 }, v.night * BREAK.seconds * 1000, linear)
    if (take === this.take) this.dawning = false
  }

  /** Another picture for the same night: the recording takes the place of the ship you were on. */
  recast(look: Look) {
    this.look = look
    this.become(look.voyage.address)
    this.aboard.captain = true
    this.aboard.follow(look.voyage.seats, look.me, this.time, null)
    this.cut()
  }

  /** The captain's own window goes dark, the last one. */
  captainLeaves() {
    this.aboard.captainLeaves(this.time, this.moves ? { water: this.water() } : null)
    this.quiet = 0
  }

  /** The pointer over the chart. Gives the candle below it. */
  read(x: number | null): Reading | null {
    const { room, look, candles } = this
    this.painted = ''
    this.hover = null
    if (x === null || !room || !look || !candles.length) return null
    const { box } = room
    const from = box.x1 - candles.length * box.step
    const i = Math.round(Math.min(candles.length - 1, Math.max(0, (x - from) / box.step - 0.5)))
    this.hover = i
    const candle = candles[i]
    const { voyage, frame } = look
    return { x: from + (i + 0.5) * box.step, candle, gain: candle.t + frame > voyage.openedAt ? candle.c / entryOf(voyage) - 1 : null }
  }

  get readable(): { from: number; step: number; count: number } | null {
    return this.room && { from: this.room.box.x1 - this.candles.length * this.room.box.step, step: this.room.box.step, count: this.candles.length }
  }

  // -------------------------------------------------------------------- frame

  /** No gliding: the values are what they are. */
  private cut() {
    this.price = 0
    this.candlesFor = ''
    this.painted = ''
    this.quiet = 0
  }

  protected update(dt: number): boolean {
    const { room, look } = this
    if (!room || !look) return false
    const { voyage, me, frame } = look
    const sea = this.moves ? { water: this.water(), stays: this.v.glide > 0 } : null
    // While a ship is passing by, its people stay where they are.
    if (this.address === voyage.address) this.aboard.follow(voyage.seats, me, this.time, sea)
    if (voyage.end && !voyage.end.kept && this.aboard.captain && this.v.night > 0 && !this.dawning) this.captainLeaves()

    const minutes = voyage.market.minutes
    const last = minutes[minutes.length - 1]
    const key = `${voyage.address} ${frame} ${last.t} ${last.c}`
    if (key !== this.candlesFor) {
      this.candlesFor = key
      this.candles = candlesOf(minutes, frame, Math.max(2, Math.floor((room.box.x1 - room.box.x0) / room.box.step)))
    }
    const you = positionOf(voyage, me)
    const entry = entryOf(voyage)
    const goal = rangeOf(this.candles, you ? [entry, you.price] : [entry])
    const k = this.price === 0 || this.still ? 1 : 1 - Math.exp(-dt * 4.5)
    const before = this.price
    this.price += (last.c - this.price) * k
    this.scale[0] += (goal[0] - this.scale[0]) * k
    this.scale[1] += (goal[1] - this.scale[1]) * k
    return Math.abs(this.price - before) > (this.scale[1] - this.scale[0]) * 1e-4
  }

  /** Where the sea is by day: on the price. */
  private get sea(): number {
    const { box } = this.room!
    return yOf({ box, scale: this.scale }, this.price)
  }

  private dayLens(room: Room): Lens {
    const k = dayScale(room)
    return { eye: EYE, heading: HEADING, focal: 620 * k, cx: room.width + (room.phone ? -3 : 11) - 148 * k, horizon: this.sea }
  }

  private nightLens(room: Room): Lens {
    const { width, height, phone } = room
    const horizon = phone ? height - 50 : height * 0.84
    const k = Math.min(width / (phone ? 527 : 852), (horizon * (phone ? 0.52 : 0.672)) / 410)
    return { eye: EYE, heading: HEADING, focal: 620 * k, cx: width - 176 * k, horizon }
  }

  private lens(room: Room): Lens {
    const { v } = this
    const base = between(this.dayLens(room), this.nightLens(room), v.glide)
    const lens = this.leaned(base)
    return { ...lens, heading: lens.heading - v.shove * 0.05, cx: lens.cx + v.shift + v.shove * room.width * 0.04 }
  }

  private water(): Water {
    const room = this.room!
    const lens = this.v.glide > 0 ? this.nightLens(room) : this.dayLens(room)
    const pier: [number, number] = room.phone ? [room.width * 0.62, Math.max(24, room.height - lens.horizon - 6)] : [room.width - 4, 46]
    return { lens, width: room.width, pier }
  }

  protected draw() {
    const { room, look, v } = this
    if (!room || !look) return
    const lens = this.lens(room)
    this.place(room, lens, look.voyage)
    if (v.glide < 1 || v.night < 1) this.drawWake(room, look, lens)

    const shot = this.shot(room.width + room.over, room.height, (v.glide > 0 ? 82 : 54) * (lens.focal / 620))
    shot.bare = look.voyage.end !== null && this.address === look.voyage.address
    if (v.night > 0 && v.night < 1) {
      const from = see(lens, this.dawning ? this.aboard.dawnFrom(!!positionOf(look.voyage, look.me)) : WHISTLE)
      shot.wave = [from.x, from.y, this.dawning ? -1 : 1]
      shot.run = this.dawning ? BREAK.turns * (1 - v.night) : BLAST.turns * v.night
      shot.ground = true
    }
    this.render(shot, lens)
  }

  /** Tell the page where the water is and where the captain's price runs. */
  private place(room: Room, lens: Lens, voyage: Voyage) {
    const { box, width, over } = room
    const water = this.sea
    const paid = yOf({ box, scale: this.scale }, entryOf(voyage))
    const now = water + 1
    const plate = paid >= water ? Math.max(paid - 26, water + 32) : Math.min(paid - 26, water - 27)
    const lean = this.v.night > 0 ? 0 : Math.max(0, over - Math.abs(this.v.shift))
    const told = [now, plate, lens.horizon, lean].map((n) => n.toFixed(1)).join()
    if (told === this.told) return
    this.told = told
    const { style } = this.host
    style.setProperty('--now', `${now.toFixed(1)}px`)
    style.setProperty('--paid', `${plate.toFixed(1)}px`)
    style.setProperty('--gap-at', `${(plate > now ? now + 30 : plate + 27).toFixed(1)}px`)
    style.setProperty('--gap', `${Math.max(0, plate > now ? plate - now - 30 : now - plate - 27).toFixed(1)}px`)
    // The bow leans over the pier, but the sea ends where the pier begins.
    const rim = lens.horizon - 30
    this.canvas.style.clipPath = `polygon(0 0, ${width + lean}px 0, ${width + lean}px ${rim}px, ${width}px ${rim}px, ${width}px 100%, 0 100%)`
  }

  private drawWake(room: Room, look: Look, lens: Lens) {
    const { width, height, box } = room
    const { voyage, me, frame } = look
    const now = look.now()
    const u = lens.focal / 620
    const share = voyage.hornAt === null && !voyage.end ? unit((voyage.autoHornAt - now) / (voyage.autoHornAt - voyage.openedAt)) : -1
    const water = this.sea
    const bow = this.dayLens(room).cx
    const you = positionOf(voyage, me)
    const first = you && voyage.seats.find((s) => s.wallet === me && !s.out)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const shot: WakeShot = {
      width,
      height,
      dpr,
      box,
      candles: this.candles,
      frame,
      scale: this.scale,
      price: this.price,
      paid: entryOf(voyage),
      lockedAt: voyage.openedAt,
      autoHornAt: voyage.autoHornAt,
      hornAt: voyage.hornAt,
      headstart: voyage.headstart,
      seats: voyage.seats,
      you: you && first ? { at: first.at, price: you.price } : null,
      sun: share < 0 ? [0, 0, 0] : [bow - 123 * u, water + 20 - share * 250 * u, 158 * u],
      water,
      crew: room.crew,
      hover: this.hover,
    }
    // The chart is drawn again only when something on it has moved.
    const key = [width, height, dpr, water.toFixed(1), this.scale.map((n) => n.toPrecision(5)), this.candlesFor, this.hover, voyage.seats.length, shot.sun[1].toFixed(0), you?.coins, this.fonts].join()
    if (key === this.painted) return
    this.painted = key
    const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)]
    if (this.wake.width !== w || this.wake.height !== h) {
      this.wake.width = w
      this.wake.height = h
    }
    paintWake(this.ctx, shot)
  }

  private fonts = false
  override letter() {
    this.fonts = document.fonts.check('600 13px "Golos Text Variable"')
    this.painted = ''
    super.letter()
  }

  get isEntering() {
    return this.entering
  }
}
