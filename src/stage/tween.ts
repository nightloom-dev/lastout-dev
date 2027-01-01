/** Small tweener for the stage. One value has one owner: the latest call wins. */

export type Ease = (k: number) => number

export const linear: Ease = (k) => k
export const easeIn: Ease = (k) => k * k * k
export const easeOut: Ease = (k) => 1 - Math.pow(1 - k, 3)
export const easeOutHard: Ease = (k) => 1 - Math.pow(1 - k, 5)
export const easeInOut: Ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
/** Hits the target at full speed and rings. For things that slam shut. */
export const slam: Ease = (k) => 1 - Math.exp(-7 * k) * Math.cos(26 * k)
/** Draws back, goes, and stops dead. For two that change places. */
export const punch: Ease = (k) => {
  const back = 0.055
  if (k < 0.24) return -back * Math.sin((k / 0.24) * (Math.PI / 2))
  if (k < 0.6) return -back + (1 + back) * Math.pow((k - 0.24) / 0.36, 2.6)
  const u = (k - 0.6) / 0.4
  return 1 + 0.045 * Math.exp(-5 * u) * Math.sin(u * 3 * Math.PI)
}

interface Run {
  from: number
  to: number
  start: number
  ms: number
  ease: Ease
  done: () => void
}

export class Tweener<T extends object> {
  private runs = new Map<keyof T, Run>()
  private values: T
  private now = 0

  constructor(values: T) {
    this.values = values
  }

  get busy() {
    return this.runs.size > 0
  }

  to(targets: Partial<T>, ms: number, ease: Ease = easeInOut, delay = 0): Promise<void> {
    const jobs = (Object.keys(targets) as (keyof T)[]).map(
      (key) =>
        new Promise<void>((resolve) => {
          this.runs.get(key)?.done()
          this.runs.set(key, {
            from: NaN,
            to: targets[key] as number,
            start: this.now + delay,
            ms: Math.max(ms, 1),
            ease,
            done: resolve,
          })
        }),
    )
    return Promise.all(jobs).then(() => undefined)
  }

  set(targets: Partial<T>) {
    for (const key of Object.keys(targets) as (keyof T)[]) {
      this.runs.get(key)?.done()
      this.runs.delete(key)
      ;(this.values as Record<keyof T, number>)[key] = targets[key] as number
    }
  }

  tick(now: number) {
    this.now = now
    const values = this.values as Record<keyof T, number>
    for (const [key, run] of this.runs) {
      if (now < run.start) continue
      if (Number.isNaN(run.from)) run.from = values[key]
      const k = Math.min(1, (now - run.start) / run.ms)
      values[key] = k >= 1 ? run.to : run.from + (run.to - run.from) * run.ease(k)
      if (k >= 1) {
        this.runs.delete(key)
        run.done()
      }
    }
  }
}
