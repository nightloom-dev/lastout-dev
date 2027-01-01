/** What the frame loops of the painted ships share: how sharp to draw, what is due, where the eye leans. */

/** A slow machine gets fewer pixels, not fewer frames. */
export class Pace {
  private pace = 16
  private quality = 1

  /** The time since the last frame, ms. A long gap is a tab that was away, not a slow machine. */
  keep(gap: number) {
    if (gap > 1000) return
    this.pace += (Math.min(gap, 120) - this.pace) * 0.06
    if (this.pace < 27 || this.quality < 0.5) return
    this.quality *= 0.75
    this.pace = 16
  }

  dprFor(width: number, height: number): number {
    return Math.max(0.75, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5.6e6 / Math.max(1, width * height))) * this.quality)
  }
}

/** Stage directions that wait for their moment, ms on the clock of whoever holds them. */
export class Waits {
  private waits: { at: number; go: () => void }[] = []

  until(at: number): Promise<void> {
    return new Promise((go) => this.waits.push({ at, go }))
  }

  run(now: number) {
    if (!this.waits.length) return
    const due = this.waits.filter((w) => w.at <= now)
    this.waits = this.waits.filter((w) => w.at > now)
    for (const w of due) w.go()
  }
}

/** With nobody at the mouse the eye breathes: where it looks at this time, s. */
export const breath = (time: number): [number, number] => [0.5 * Math.sin(time * 0.31), 0.3 * Math.sin(time * 0.23 + 1)]

/** The eye follows the hand softly. */
export function ease(lean: [number, number], [x, y]: [number, number], dt: number) {
  const pull = 1 - Math.exp(-dt * 3.2)
  lean[0] += (x - lean[0]) * pull
  lean[1] += (y - lean[1]) * pull
}
