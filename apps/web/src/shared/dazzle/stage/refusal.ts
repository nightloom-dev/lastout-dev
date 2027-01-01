/**
 * The captain pulls to get out, and the hull shuts on them. The landing and the
 * stage of a voyage play the same move.
 */
import { BARE, PAINTED, PULL, RUN, slamTo } from './pace'
import { easeIn, easeInOut, linear, slam, type Tweener } from './tween'

interface Pulled {
  free: number
  phase: number
  sweep: number
  shove: number
  heave: number
}

export interface Refusal {
  tween: Pick<Tweener<Pulled>, 'to' | 'set'>
  v: Pulled
  /** Turns of the stripes per second. */
  run: (turns: number) => void
  wait: (ms: number) => Promise<void>
  /** Another move has taken the stage since this one began. */
  stale: () => boolean
  slammed: () => void
}

export async function playRefusal({ tween, v, run, wait, stale, slammed }: Refusal) {
  run(RUN.betrayal)
  void tween.to({ free: 1 }, 700, easeIn)
  void tween.to({ sweep: BARE }, 820, easeInOut)
  void tween.to({ shove: 1 }, PULL, easeIn)
  await wait(PULL)
  if (stale()) return
  run(0)
  void tween.to({ phase: slamTo(v.phase), free: 0 }, 90, linear)
  void tween.to({ sweep: PAINTED }, 130, linear)
  void tween.to({ shove: 0 }, 900, slam)
  v.heave = -5
  void tween.to({ heave: 0 }, 1100, slam)
  slammed()
  await wait(1100)
  if (!stale()) tween.set({ phase: 0 })
}
