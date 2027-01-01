/**
 * Where the camera stands in each scene, for any screen.
 *
 * All pictures are of the same ship from its port bow. Lengths here are ship
 * units; a view turns them into css px with one number, the unit of the frame.
 */
import { see, type Lens } from '../../../shared/dazzle/engine/lens'
import type { Disc } from '../../../shared/dazzle/engine/solid-renderer'
import { STACK, type Vec3 } from '../../../shared/dazzle/engine/solid'

export interface Room {
  width: number
  height: number
  /** Where the words of the bow frame are, css px from the top left of the screen. */
  copy: { top: number; right: number }
}

/** A tall screen has the ship above the words, a wide one beside them. */
export const isTall = (room: Room) => room.width < room.height * 0.95

/**
 * The bow frame, measured from the middle of the view and from the horizon in
 * units of the frame: where the ship begins, ends, and how high it is.
 */
const BOW = { eye: [1190, 12, -215] as Vec3, heading: 0.72, focal: 900, left: -118, right: 662, top: 762, foot: 36 } as const

/** Css px at the top of a tall screen that belong to the name of the page. */
const HEAD = 54

function bowUnit(room: Room): number {
  if (!isTall(room)) return room.height / (BOW.top + 162)
  const water = room.copy.top - 30
  return Math.min((water - HEAD) / (BOW.top + BOW.foot), room.width / ((BOW.right - BOW.left) * 0.84))
}

/** The poster: a wall of a bow over the headline, from water level. */
export function bowView(room: Room): Lens {
  const u = bowUnit(room)
  const span = (BOW.right - BOW.left) * u
  const from = isTall(room) ? 0 : room.copy.right + 24
  const spare = room.width - from - span
  // Room to spare goes to both sides. Without it the stern runs off the screen, never the bow.
  const left = from + Math.max(isTall(room) ? 8 : 0, spare * 0.5)
  const water = isTall(room) ? room.copy.top - 30 : room.height - 50 * u
  return { eye: BOW.eye, heading: BOW.heading, focal: BOW.focal * u, cx: left - BOW.left * u, horizon: water - BOW.foot * u }
}

/** The sun stands behind the ship, clear of the bow. */
export function sunOf(room: Room): Disc {
  const u = bowUnit(room)
  const { cx, horizon } = bowView(room)
  // Lower on a tall screen: the name of the page is up there.
  return isTall(room) ? [cx + 400 * u, horizon - 440 * u, 292 * u] : [cx + 392 * u, horizon - 520 * u, 318 * u]
}

/** Up against the hull: nothing but stripes. */
export function wallView(room: Room): Lens {
  const u = bowUnit(room)
  return { eye: [1000, 70, -205], heading: 1.2, focal: 1150 * u, cx: room.width * 0.4, horizon: room.height * 0.62 }
}

const SIDE: Vec3 = [1080, 24, -960]
const SIDE_TALL: Vec3 = [1240, 22, -900]

/** Where the camera stands while boats are on the water. They keep their distance. */
export const EYES = [BOW.eye, SIDE, SIDE_TALL]
/** And the way it goes, from the side of the ship back to its bow. */
export const WAYS: [from: Vec3, to: Vec3][] = [
  [SIDE, BOW.eye],
  [SIDE_TALL, BOW.eye],
]

/**
 * The whole ship from the side, with sea in front of it for the boats.
 * sky: css px from the top that the funnels leave free. Where there is not enough
 * of it the ship stands lower, and if that will not do it is further away.
 */
export function sideView(room: Room, sky = 0): Lens {
  const { width, height } = room
  const tall = isTall(room)
  const [eye, heading] = tall ? [SIDE_TALL, 1.12] : [SIDE, 1.24]
  const wish = tall ? Math.min(width * 1.86, height * 0.95) : Math.min(width * 0.78, height * 1.2)
  // Css px from the horizon to the top of the first funnel, at a focal length of one.
  const high = -see({ eye, heading, focal: 1, cx: 0, horizon: 0 }, STACK).y
  const [usual, lowest] = tall ? [0.71, 0.8] : [0.81, 0.84]
  const horizon = Math.min(height * lowest, Math.max(height * usual, sky + wish * high))
  const focal = Math.min(wish, (horizon - sky) / high)
  return { eye, heading, focal, cx: tall ? width * 0.46 : width / 2 - focal * 0.2, horizon }
}

/** The bridge, close: one lit window and nothing else. */
export function bridgeView(room: Room): Lens {
  const size = Math.min(room.width, room.height)
  return { eye: [905, 286, -300], heading: 1.12, focal: size * 1.55, cx: room.width * 0.5, horizon: room.height * 0.52 }
}
