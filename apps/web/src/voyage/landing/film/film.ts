/**
 * The landing: one ship, one camera, one take.
 *
 * The picture is fixed and the page scrolls over it. Scrolling moves the camera.
 * What happens in front of it plays by itself, in its own time: film/cues.ts says
 * when. It runs outside React, and without WebGL too: then only the words change.
 */
import { patternFrom } from '../../../shared/dazzle/engine/pattern'
import { CARD_PLAN } from '../../../shared/dazzle/engine/still'
import { BARE, BLAST, BREAK, glideTo, PAINTED, PULL, RUN, slamTo, STOP } from '../../../shared/dazzle/stage/pace'
import { easeIn, easeInOut, easeOut, easeOutHard, linear, punch, slam, Tweener } from '../../../shared/dazzle/stage/tween'
import { Crew, type CrewState } from './crew'
import { actAt, CUT, DAWN, HEADSTART, HORN, leftAt, Scene, standAt, SWAP, ticks, type Act, type Span } from './cues'
import { between, see, type Lens } from '../../../shared/dazzle/engine/lens'
import { FilmRenderer, type Disc, type Livery, type Sheet, type Shot } from '../../../shared/dazzle/engine/solid-renderer'
import { WHISTLE } from '../../../shared/dazzle/engine/solid'
import { bowView, bridgeView, isTall, sideView, sunOf, wallView, type Room } from './views'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** The page as laid out right now. */
export interface Plan extends Room {
  hero: Span
  order: Span
  card: Span
  horn: Span
  ballot: Span
  /** The card on the screen while its scene is held. */
  plastic: Rect
  /** How far down the sky belongs to the words of the horn and to most of its clock, css px. */
  sky: number
  /** Where the words of the last scene stand, once it fills the screen. */
  stand: Room['copy']
  /** Right end of the vote button there: the searchlight shines from it. */
  lamp: [number, number]
}

export interface FilmEvents {
  /** The curtain is open and the ship stands. */
  entered: () => void
  /** The hull has just shut on the visitor. */
  slam: () => void
  /** How far the two in the queue have changed places: 0 to 1, and a little beyond as they swing. */
  order: (share: number) => void
  /** The sheet around the card: null while it is not on screen, then 0 closed to 1 open. */
  card: (open: number | null) => void
  /** Night has fallen, or lifted. deep: nothing is painted behind the ship, the page has to be dark by itself. */
  dark: (on: boolean, deep: boolean) => void
  /** What the clock says, s, and the share of the headstart that is left. */
  clock: (says: number, share: number) => void
  /** Which words belong to the horn right now. */
  act: (act: Act) => void
}

/** A scene that is all words may still have this much of the screen to come when it starts. */
const EARLY = 0.12

const unit = (t: number) => Math.min(1, Math.max(0, t))
const ramp = (t: number, from: number, to: number) => unit((t - from) / (to - from))
const smooth = (t: number) => t * t * (3 - 2 * t)

interface Values {
  /** The curtain: 0 covers the screen, 1 is gone. */
  curtain: number
  free: number
  phase: number
  sweep: number
  /** The captain pulls: 0 at rest, 1 as far as it goes. */
  shove: number
  heave: number
  /** 0 below the horizon, 1 in its place. */
  sun: number
  /** The camera steps closer at the entry. */
  near: number
  /** The searchlight. */
  lamp: number
  /** The queue: 0 the captain is first, 1 the visitor is. */
  swap: number
  /** The dawn after a vote, s. */
  day: number
}

export class Film {
  private renderer: FilmRenderer | null = null
  private livery: Livery
  private crew: Crew
  private plan: Plan | null = null
  private v: Values = { curtain: 1, free: 0, phase: 0, sweep: PAINTED, shove: 0, heave: 0, sun: 1, near: 1, lamp: 0, swap: 0, day: 0 }
  private tween = new Tweener(this.v)
  private queue = new Scene(SWAP.wait, SWAP.wait + SWAP.takes)
  private cut = new Scene(CUT.wait, CUT.wait + CUT.takes)
  private horn = new Scene(HORN.blast, HORN.out)
  /** How near the camera is to the captain's window, 0 to 1. */
  private close = 0
  private voted = false
  private dawning = false
  private speed = 0
  private take = 0
  private waits: { at: number; go: () => void }[] = []

  private raf = 0
  private last = 0
  private time = 0
  /** Scroll position, eased: a mouse wheel moves in steps, a camera does not. */
  private scroll = NaN
  private pointer: { x: number; y: number; at: number } | null = null
  /** Parallax, eased. */
  private lean: [number, number] = [0, 0]
  private spot: [number, number] | null = null
  /** When the searchlight was last drawn, s. */
  private shone = 0
  /** The visitor's hand is on the vote button: the light opens up. */
  private eager = 0
  private wantsMore = false

  private pace = 16
  private quality = 1
  private quiet = 0
  private drawn = ''
  private told: { order: number; card: number | null; dark: string; left: number; says: number; act: Act | null } = {
    order: NaN,
    card: NaN,
    dark: '',
    left: NaN,
    says: HEADSTART,
    act: null,
  }
  /** When the clock last ticked, s. */
  private ticked = 0
  /** Keep drawing but let no time pass. For screenshots. */
  paused = false
  private blind = false

  constructor(
    canvas: HTMLCanvasElement,
    address: string,
    private on: FilmEvents,
    /** Reduced motion: cuts instead of moves. */
    private still: boolean,
  ) {
    this.livery = { starboard: patternFrom(address, 'starboard'), port: patternFrom(address, 'port') }
    this.crew = new Crew(address)
    try {
      this.renderer = new FilmRenderer(canvas)
      this.renderer.setName('LASTOUT')
      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
      canvas.addEventListener('webglcontextrestored', () => {
        this.renderer?.setup()
        this.drawn = ''
        this.quiet = 0
      })
    } catch {
      this.renderer = null
    }
  }

  get canDraw(): boolean {
    return this.renderer !== null
  }

  // ---------------------------------------------------------------- lifecycle

  start() {
    this.last = performance.now()
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame)
      const gap = now - this.last
      this.last = now
      if (!this.paused) {
        this.keepPace(gap)
        this.update(Math.min(0.25, gap / 1000))
      }
      if (!this.blind) this.draw()
    }
    this.raf = requestAnimationFrame(frame)
  }

  /** Move time by hand, in even steps. For exact screenshots: set paused first. */
  async advance(seconds: number) {
    this.blind = true
    for (let left = seconds; left > 1e-6; left -= 1 / 60) {
      this.update(1 / 60)
      // Let stage directions that were waiting for this moment run.
      await Promise.resolve()
    }
    this.blind = false
    this.quiet = 0
  }

  dispose() {
    this.take++
    cancelAnimationFrame(this.raf)
    this.renderer?.dispose()
  }

  layout(plan: Plan) {
    this.plan = plan
    this.drawn = ''
    this.quiet = 0
  }

  /** Where the hand is, css px on the screen. Null when it has left. */
  setPointer(x: number | null, y = 0) {
    this.pointer = x === null ? null : { x, y, at: this.time }
  }

  setEager(value: boolean) {
    this.wantsMore = value
  }

  // --------------------------------------------------------------- directions

  private wait(ms: number): Promise<void> {
    if (this.still) return Promise.resolve()
    return new Promise((go) => this.waits.push({ at: this.time * 1000 + ms, go }))
  }

  /** Letter the bow again, once the web font is there. */
  letter() {
    this.renderer?.setName('LASTOUT')
    this.quiet = 0
  }

  /** The page opens on stripes. They stop, they thin out, and they were a ship. */
  async enter(ready: Promise<unknown>) {
    if (this.still || !this.renderer) {
      this.settle()
      this.on.entered()
      return
    }
    const take = ++this.take
    const { tween, v } = this
    tween.set({ curtain: 0, free: 1, phase: 0.3, sweep: BARE, sun: 0, near: 0 })
    this.speed = RUN.first
    await Promise.all([this.wait(560), Promise.race([ready, this.wait(1500)])])
    if (take !== this.take) return
    this.speed = 0
    void tween.to({ phase: glideTo(v.phase), free: 0 }, STOP.ms, easeOut)
    void tween.to({ near: 1 }, 2300, easeInOut, 180)
    void tween.to({ curtain: 1 }, 1500, easeInOut, 420)
    void tween.to({ sun: 1 }, 1700, easeOut, 900)
    await tween.to({ sweep: PAINTED }, 1250, easeInOut, 820)
    if (take !== this.take) return
    tween.set({ phase: 0 })
    this.on.entered()
  }

  /** The ship is simply there. */
  settle() {
    this.take++
    this.speed = 0
    this.quiet = 0
    this.tween.set({ curtain: 1, free: 0, phase: 0, sweep: PAINTED, shove: 0, heave: 0, sun: 1, near: 1 })
  }

  /** The visitor plays the captain and tries to sell first. The program says no. */
  async refuse() {
    if (this.still || !this.renderer) {
      this.on.slam()
      return
    }
    this.settle()
    const take = this.take
    const { tween, v } = this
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

  /** Who gets out first: everywhere else it is the captain. */
  show(side: 'before' | 'after') {
    const swap = side === 'after' ? 1 : 0
    // Asked for by hand, it does not change by itself any more.
    this.queue.t = Math.max(this.queue.t, this.queue.wait)
    if (this.still) this.tween.set({ swap })
    else void this.tween.to({ swap }, SWAP.takes * 1000, punch)
  }

  /** This visitor has voted. Where the vote is, it is day for them. */
  setVoted(on: boolean) {
    this.voted = on
  }

  // -------------------------------------------------------------------- frame

  /** A slow machine gets fewer pixels, not fewer frames. */
  private keepPace(gap: number) {
    if (gap > 1000 || !this.renderer) return
    this.pace += (Math.min(gap, 120) - this.pace) * 0.06
    if (this.pace < 27 || this.quality < 0.5) return
    this.quality *= 0.75
    this.pace = 16
  }

  private update(dt: number) {
    this.time += dt
    const ms = this.time * 1000
    if (this.waits.length) {
      const due = this.waits.filter((w) => w.at <= ms)
      this.waits = this.waits.filter((w) => w.at > ms)
      for (const w of due) w.go()
    }
    this.tween.tick(ms)
    this.v.phase += this.speed * dt

    const plan = this.plan
    if (!plan) return
    const y = window.scrollY
    const before = this.scroll
    const far = Math.abs(y - this.scroll) > plan.height * 2.5
    this.scroll = this.still || Number.isNaN(this.scroll) || far ? y : this.scroll + (y - this.scroll) * (1 - Math.exp(-dt * 9))
    if (Math.abs(y - this.scroll) < 0.4) this.scroll = y
    this.play(dt, plan, y)

    const playing = this.cut.playing || this.horn.playing || (this.close > 0 && this.close < 1)
    const busy = playing || this.tween.busy || this.speed > 0 || this.scroll !== before || (this.pointer && this.time - this.pointer.at < 1.5)
    this.quiet = busy ? 0 : this.quiet + 1

    const pull = 1 - Math.exp(-dt * 3.2)
    const [px, py] = this.hand(plan)
    this.lean[0] += (px - this.lean[0]) * pull
    this.lean[1] += (py - this.lean[1]) * pull
    this.eager += ((this.wantsMore ? 1 : 0) - this.eager) * (1 - Math.exp(-dt * 5))
    this.tell(plan, y)
  }

  /** Where the eye leans, -1 to 1 both ways. With nobody at the mouse it breathes. */
  private hand({ width, height }: Plan): [number, number] {
    if (this.still) return [0, 0]
    if (!this.pointer) return [0.5 * Math.sin(this.time * 0.31), 0.3 * Math.sin(this.time * 0.23 + 1)]
    return [(this.pointer.x / width) * 2 - 1, (this.pointer.y / height) * 2 - 1]
  }

  /** The scenes with a time of their own. */
  private play(dt: number, plan: Plan, y: number) {
    const { queue, cut, horn, still, tween, v } = this
    const H = plan.height
    const time = still ? 0 : dt

    const line = standAt(y, plan.order, H, EARLY)
    const moved = queue.started
    queue.step(time, line)
    if (line.away) {
      const swap = line.away === 'ahead' ? 0 : 1
      if (v.swap !== swap) tween.set({ swap })
    } else if (queue.started && !moved) this.show('after')

    cut.step(time, standAt(y, plan.card, H))

    const night = standAt(y, plan.horn, H, EARLY)
    const b = this.arrival(plan)
    if (still) {
      horn.t = horn.end * unit(night.held / 0.94)
      // Nightfall is a cut: there is before the horn, and there is the headstart.
      if (horn.t >= HORN.blast) horn.t = Math.max(horn.t, HORN.go)
    } else {
      const silent = !horn.started
      // Whoever scrolls on is not held: the rest hurries, and is over before the last scene stands.
      horn.step(time * (1 + 14 * ramp(b, 0, 0.3)), night)
      horn.t = Math.max(horn.t, horn.end * ramp(b, 0.1, 0.7))
      if (silent && horn.playing) {
        // The whole ship feels it.
        v.heave = -4
        void tween.to({ heave: 0 }, 1300, slam)
      }
    }
    if (horn.t < HORN.alone) this.close = 0
    else if (still) this.close = 1
    else if (b <= 0) this.close = Math.min(1, this.close + time / 1.8)
    v.lamp += ((b > 0.86 && !this.voted ? 1 : 0) - v.lamp) * (still ? 1 : 1 - Math.exp(-time * 7.5))

    const dawning = this.voted && b > (this.dawning ? 0.4 : 0.6)
    if (dawning !== this.dawning) {
      this.dawning = dawning
      if (still) tween.set({ day: dawning ? DAWN.end : 0 })
      else if (dawning) void tween.to({ day: DAWN.end }, (DAWN.end - v.day) * 1000, linear)
      else void tween.to({ day: 0 }, 900, linear)
    }
  }

  /** How far the last scene has come up, 0 to 1. */
  private arrival(plan: Plan): number {
    return unit((this.scroll - (plan.ballot.top - plan.height)) / plan.height)
  }

  /** The words of the page follow the same clock as the picture. */
  private tell(plan: Plan, y: number) {
    const { told, on, v, horn } = this
    if (v.swap !== told.order) on.order((told.order = v.swap))

    // Until it is cut out the card is a part of the wall.
    const open = this.cardOpen(plan, y)
    const card = (y < plan.card.top && !open) || y >= plan.horn.top + plan.height ? null : open
    if (card !== told.card) on.card((told.card = card))

    const act = actAt(horn.t)
    if (act !== told.act) on.act((told.act = act))
    const { dark, deep } = this.evening(plan)
    if (`${dark} ${deep}` !== told.dark) {
      told.dark = `${dark} ${deep}`
      on.dark(dark, deep)
    }

    const left = leftAt(ramp(horn.t, HORN.go, HORN.zero))
    if (left !== told.left) {
      told.left = left
      const says = ticks(left)
      // In a hurry it skips: digits this big may not flicker.
      if (this.still || left === 0 || left === HEADSTART || (says !== told.says && this.time - this.ticked > 0.19)) {
        told.says = says
        this.ticked = this.time
      }
      on.clock(told.says, left / HEADSTART)
    }
  }

  /** Without motion a change is a cut: there is before, and there is after. */
  private snap(t: number): number {
    return this.still ? (t < 0.5 ? 0 : 1) : t
  }

  private cardOpen(plan: Plan, y: number): number {
    if (this.still || !this.renderer) return 1
    // The horn must not come while the wall still stands: scrolling on opens it too.
    const pushed = ramp(standAt(y, plan.card, plan.height).held, 0.45, 0.96)
    return Math.max(easeInOut(this.cut.share), pushed)
  }

  /** How late it is, from the horn to the end of the page. */
  private evening(plan: Plan) {
    const { t } = this.horn
    const { day } = this.v
    const b = this.arrival(plan)
    const during = ([from, to]: readonly [number, number]) => ramp(day, from, to)
    const night = Math.min(this.snap(ramp(t, HORN.blast, HORN.go)), 1 - this.snap(during(DAWN.light)))
    const dark = night >= 1
    return {
      b,
      day,
      night,
      dark,
      /** The page behind the film is dark by itself: the clock stands there. */
      deep: dark && (b <= 0 || t < HORN.alone || !this.renderer),
      crew: {
        gone: ramp(t, HORN.go, HORN.zero) * (1 - easeInOut(during(DAWN.home))),
        captain: t < HORN.leaves || day > DAWN.captain,
        you: true,
        vote: during(DAWN.window),
      },
    }
  }

  private draw() {
    const { plan, renderer: r } = this
    if (!r || !plan) return
    // Nothing but swell on the water: every other frame will do. Without motion, none.
    if (this.quiet > 40 && (this.still || this.quiet % 2)) return
    const { width, height: H } = plan
    const y = window.scrollY
    const dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5.6e6 / (width * H))) * this.quality)
    const shot: Shot = {
      width,
      height: H,
      dpr,
      time: this.still ? 0 : this.time,
      lift: this.still ? 0 : Math.sin(this.time * 0.9) * 1.1 + this.v.heave,
      free: this.v.free,
      phase: this.v.phase,
      sweep: this.v.sweep,
      night: 0,
      wave: [0, 0, 1],
      run: 0,
      edge: 0,
      ground: true,
      spot: [0, 0, 0],
      lampAt: [0, 0],
      sun: [0, 0, 0],
      mirror: 0,
    }

    if (y < plan.order.top) this.drawBow(r, plan, shot)
    else if (y + H <= plan.order.top + plan.order.height) this.blank(r, shot, 'order')
    else if (y + H <= plan.horn.top) this.drawCut(r, plan, shot, y)
    else this.drawHorn(r, plan, shot, y)
  }

  /** A frame that does not depend on time is drawn once. */
  private blank(r: FilmRenderer, shot: Shot, key: string) {
    const drawn = `${key} ${shot.width} ${shot.height} ${shot.dpr}`
    if (drawn === this.drawn) return
    this.drawn = drawn
    r.draw(shot, null, this.livery, null)
  }

  /** Lean with the hand, but keep the bow where the layout put it. */
  private leaned(lens: Lens, amount = 1): Lens {
    const [x, y] = this.lean
    const eye: Lens['eye'] = [lens.eye[0] + y * 7 * amount, lens.eye[1] - y * 3 * amount, lens.eye[2] + x * 16 * amount]
    return { ...lens, eye, heading: lens.heading + x * 0.034 * amount }
  }

  private drawBow(r: FilmRenderer, plan: Plan, shot: Shot) {
    const { v } = this
    const bow = bowView(plan)
    const t = this.snap(smooth(unit(this.scroll / plan.order.top)))
    let lens = between(this.leaned(bow), wallView(plan), t)
    const zoom = 0.88 + 0.12 * v.near
    lens = { ...lens, focal: lens.focal * zoom, heading: lens.heading + v.shove * 0.05, cx: lens.cx + v.shove * plan.width * 0.045 }
    const sun = sunOf(plan)
    // The sun is far away: it hardly moves when the camera does.
    shot.sun = [sun[0] - this.lean[0] * 10 + t * plan.width * 0.12, lens.horizon + (sun[1] - bow.horizon) * v.sun + (1 - v.sun) * sun[2] * 1.02, sun[2]]
    shot.mirror = Math.max(24, this.seaDepth(plan, bow.horizon))
    this.light(r, { gone: 0, captain: true, you: false, vote: 0 }, lens)
    this.drawn = ''
    r.draw(shot, lens, this.livery, v.curtain < 1 ? this.curtain(plan) : null)
  }

  private seaDepth(plan: Plan, horizon: number): number {
    return isTall(plan) ? Math.min(plan.copy.top - horizon + 40, 130) : (plan.height - horizon) * 1.9
  }

  private curtain(plan: Plan): Sheet {
    const across = isTall(plan) ? 620 : 1050
    const per = across / plan.width
    const [x, y] = sunOf(plan)
    return {
      pattern: this.livery.port,
      map: [1000 - across, -20, per],
      open: this.v.curtain,
      from: [x, y],
      keep: [0, 0, 0, 0],
      painted: false,
      free: this.v.free,
      phase: this.v.phase,
    }
  }

  /** The card is cut out of a wall of stripes: everything around it thins away. */
  private drawCut(r: FilmRenderer, plan: Plan, shot: Shot, y: number) {
    const open = this.cardOpen(plan, y)
    // The wall stands still behind the page. Once there is a card in it, it goes where the card goes.
    const top = plan.plastic.y + (open > 0 ? Math.max(0, plan.card.top - y) : 0)
    const drawn = `cut ${open} ${shot.width} ${shot.height} ${shot.dpr} ${plan.plastic.x} ${top} ${plan.plastic.width}`
    if (drawn === this.drawn) return
    this.drawn = drawn
    const { x, width, height } = plan.plastic
    // The same plan the card itself is painted by, carried on past its edges.
    const per = CARD_PLAN.units / width
    const sheet: Sheet = {
      pattern: this.livery.starboard,
      map: [CARD_PLAN.from - x * per, CARD_PLAN.base - (plan.height - top - height) * per, per],
      open,
      from: [x + width / 2, top + height / 2],
      keep: [x, top, x + width, top + height],
      painted: true,
      free: 0,
      phase: 0,
    }
    r.draw(shot, null, this.livery, open < 1 ? sheet : null)
  }

  private drawHorn(r: FilmRenderer, plan: Plan, shot: Shot, y: number) {
    const { v, horn, crew } = this
    const H = plan.height
    const { b, day, night, deep, crew: aboard } = this.evening(plan)
    const last: Room = { width: plan.width, height: H, copy: plan.stand }
    const side = sideView(plan, plan.sky)
    const closer: Lens = { ...side, focal: side.focal * 1.09 }
    let lens = between(side, closer, this.still ? 0 : ramp(horn.t, HORN.blast, HORN.alone))
    lens = between(lens, bridgeView(plan), easeInOut(this.close))
    const bow = bowView(last)
    lens = between(lens, this.leaned(bow, 0.8), this.snap(easeInOut(ramp(b, 0.05, 0.92))))
    // The picture comes up with its scene, and leaves with the last one.
    const rise = Math.max(0, plan.horn.top - y) - Math.max(0, y - plan.ballot.top)
    lens = { ...lens, horizon: lens.horizon + rise }

    shot.night = night
    shot.edge = Math.max(0, plan.horn.top - y)
    shot.ground = !deep
    shot.mirror = Math.max(0, Math.min(150, (H - lens.horizon) * 0.9))
    if (night > 0 && night < 1) {
      // Night comes out of the horn. Day comes out of the window the vote has lit.
      const from = see(lens, day > 0 ? crew.yours : WHISTLE)
      shot.wave = [from.x, from.y, day > 0 ? -1 : 1]
      shot.run = day > 0 ? BREAK.turns * (1 - night) : BLAST.turns * night
    }

    if (v.lamp > 0.004) this.searchlight(last, shot, lens, [plan.lamp[0], plan.lamp[1] + rise])
    if (day > 0) {
      const up = this.snap(easeOut(ramp(day, ...DAWN.sun)))
      const sun = sunOf(last)
      shot.sun = [sun[0], lens.horizon + (sun[1] - bow.horizon) * up + (1 - up) * sun[2] * 1.02, sun[2]]
    }
    this.light(r, aboard, lens)
    this.drawn = ''
    r.draw(shot, lens, this.livery, null)
  }

  private light(r: FilmRenderer, state: Omit<CrewState, 'time' | 'heading'>, lens: Lens) {
    const { crew } = this
    crew.update({ ...state, time: this.still ? 0 : this.time, heading: lens.heading })
    r.setPanes(crew.data, crew.count, crew.windows)
  }

  /** A round piece of day that follows the hand, or looks around by itself. */
  private searchlight(room: Room, shot: Shot, lens: Lens, lamp: [number, number]) {
    const u = lens.focal / 900
    const mid: [number, number] = [lens.cx + 200 * u, lens.horizon - 380 * u]
    const t = this.still ? 0 : this.time
    let goal: [number, number] = [mid[0] + Math.sin(t * 0.43) * 190 * u, mid[1] + Math.sin(t * 0.61 + 0.6) * 170 * u]
    const tall = isTall(room)
    const radius = (tall ? 170 : 205) * u * (1 + this.eager * 1.5)
    if (this.pointer && this.time - this.pointer.at < 5) {
      // It stays on the ship's side of the screen: the words have their own light.
      const { x, y } = this.pointer
      const left = tall ? 0 : room.copy.right + radius * 0.92
      const floor = tall ? room.copy.top - radius * 0.94 : room.height
      goal = [Math.max(x, left), Math.min(y, floor)]
    }
    if (this.eager > 0.02) goal = [goal[0] + (mid[0] + 60 * u - goal[0]) * this.eager, goal[1] + (mid[1] - goal[1]) * this.eager]
    this.spot ??= [...goal]
    const k = this.still ? 1 : 1 - Math.exp(-(this.time - this.shone) * 7)
    this.shone = this.time
    this.spot[0] += (goal[0] - this.spot[0]) * k
    this.spot[1] += (goal[1] - this.spot[1]) * k
    shot.spot = [this.spot[0], this.spot[1], radius * easeOutHard(unit(this.v.lamp))] satisfies Disc
    shot.lampAt = lamp
  }
}
