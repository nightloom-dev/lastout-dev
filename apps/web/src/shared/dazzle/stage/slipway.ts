/**
 * The slipway: a ship nobody has locked yet. Its stripes run, because nobody can
 * tell where it is going, and it gets its paint from the stern on while the
 * captain makes up their mind. When their money is locked the stripes stop and
 * the paint runs over the rest of the hull.
 */
import { EYE, HEADING, Hull } from './hull'
import { BARE, glideTo, PAINTED, RUN, STOP } from './pace'
import { easeIn, easeInOut, easeOut, slam } from './tween'

/** Where the ship lies in the picture, css px. */
export interface Slip {
  width: number
  height: number
  /** The line of the water. */
  water: number
  /** Px per ship unit at the distance of the camera. */
  k: number
  cx: number
}

/** The phase at which the stripes of a hull that can't move look best. */
const POSE = 0.8

export class Slipway extends Hull {
  private slip: Slip | null = null
  private launched = false

  constructor(canvas: HTMLCanvasElement, still: boolean) {
    super(canvas, still)
    this.aboard.captain = false
    this.tween.set({ free: 1, phase: POSE, sweep: BARE })
    this.speed = this.moves ? RUN.open : 0
  }

  layout(slip: Slip) {
    this.slip = slip
    this.quiet = 0
  }

  /** The ship that is being built, and how far its paint has come, ship units. */
  show(address: string, paint: number) {
    if (address === this.address) {
      if (!this.launched) this.coat(paint)
      return
    }
    const take = ++this.take
    const arrive = () => {
      this.become(address)
      this.launched = false
      this.aboard.captain = false
      this.tween.set({ free: 1, phase: POSE, sweep: BARE, heave: 0 })
      this.speed = this.moves ? RUN.open : 0
      this.coat(paint)
    }
    const sailed = this.launched
    if (sailed && this.moves) void this.pass(take, arrive)
    else arrive()
  }

  private coat(paint: number) {
    if (this.moves) void this.tween.to({ sweep: paint }, 720, easeInOut)
    else this.tween.set({ sweep: paint })
    this.quiet = 0
  }

  /** The one that was launched sails away, and the next keel is laid. */
  private async pass(take: number, arrive: () => void) {
    const far = this.slip!.width
    await this.tween.to({ shift: far * 0.9 }, 520, easeIn)
    if (take !== this.take) return
    arrive()
    this.tween.set({ shift: -far * 0.95 })
    await this.tween.to({ shift: 0 }, 900, easeOut)
  }

  /** The money is on its way. Everything runs a little faster until it is locked. */
  hurry(on: boolean) {
    if (this.moves && !this.launched) this.speed = on ? RUN.first : RUN.open
  }

  /** Locked: the stripes stand, the paint runs over the bow, and the captain's window is lit. */
  async launch() {
    this.launched = true
    this.aboard.captain = true
    const take = ++this.take
    const { tween, v } = this
    this.speed = 0
    if (!this.moves) {
      tween.set({ free: 0, phase: 0, sweep: PAINTED })
      this.quiet = 0
      return
    }
    void tween.to({ phase: glideTo(v.phase), free: 0 }, STOP.ms, easeOut)
    v.heave = -5
    void tween.to({ heave: 0 }, 1300, slam)
    await tween.to({ sweep: PAINTED }, 1250, easeInOut, 420)
    if (take === this.take) tween.set({ phase: 0 })
  }

  protected update(): boolean {
    return false
  }

  protected draw() {
    const { slip, v } = this
    if (!slip) return
    const lens = this.leaned({ eye: EYE, heading: HEADING, focal: 620 * slip.k, cx: slip.cx, horizon: slip.water })
    this.render(this.shot(slip.width, slip.height, 58 * slip.k), { ...lens, cx: lens.cx + v.shift })
  }
}
