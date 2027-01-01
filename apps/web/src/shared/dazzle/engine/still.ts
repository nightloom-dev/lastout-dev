/**
 * Small pictures of ships: fleet thumbnails, plates, cards, share images.
 * One hidden WebGL canvas paints them all and copies into ordinary 2D canvases,
 * so a page can show as many ships as it likes on a single GL context.
 */
import { PAINT } from './paints'
import { patternFrom, pennant, type Pattern, type Side } from './pattern'
import { DazzleRenderer, LIGHT_STRIDE, LOCKED, TONE, type Camera, type Look } from './renderer'
import { rngFrom } from './random'
import { shipWindows } from './ship'

/** Which piece of the ship's side a card is cut from: ship units across, from the stern, from the water. */
export const CARD_PLAN = { units: 620, from: 250, base: -30 } as const

let shared: DazzleRenderer | null | undefined

function studio(): DazzleRenderer | null {
  if (shared !== undefined) return shared
  try {
    const canvas = document.createElement('canvas')
    shared = new DazzleRenderer(canvas)
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    canvas.addEventListener('webglcontextrestored', () => shared?.setup())
  } catch {
    shared = null
  }
  return shared
}

/** False where WebGL 2 is missing or switched off. Screens then say so in words. */
export function canPaint(): boolean {
  return studio() !== null
}

const patterns = new Map<string, Pattern>()
export function patternOf(address: string, side: Side = 'starboard'): Pattern {
  const key = `${address}/${side}`
  let p = patterns.get(key)
  if (!p) {
    p = patternFrom(address, side)
    if (patterns.size > 200) patterns.clear()
    patterns.set(key, p)
  }
  return p
}

/** Who is aboard apart from the crowd. */
interface Aboard {
  /** The visitor: one window in the middle of the upper row is pink. */
  you?: boolean
  /** The captain has left, and their light is out. */
  forsaken?: boolean
}

function litWindows(address: string, fill: number, { you = false, forsaken = false }: Aboard = {}): { data: Float32Array; count: number } {
  const windows = shipWindows()
  const order = rngFrom(`${address}/lamps`).shuffle(Array.from({ length: windows.length - 1 }, (_, i) => i))
  const taken = new Set(order.slice(0, Math.round(fill * (windows.length - 1))))
  const mine = you ? windows.findIndex((w) => w.y > 200 && w.x > 560) : -1
  const data = new Float32Array(windows.length * LIGHT_STRIDE)
  windows.forEach((w, i) => {
    const lit = w.captain ? !forsaken : i === mine || taken.has(i)
    const tone = w.captain ? TONE.captain : i === mine ? TONE.you : TONE.lamp
    data.set([w.x, w.y, w.depth, w.round ? 1 : 0, w.w, w.h, i === mine ? 1.5 : 1, tone, lit ? 1 : 0, 1, 0, 0], i * LIGHT_STRIDE)
  })
  return { data, count: windows.length }
}

function begin(target: HTMLCanvasElement, width: number, height: number, dpr: number) {
  const r = studio()
  const ctx = target.getContext('2d')
  if (!r || !ctx || width < 2 || height < 2) return null
  const w = Math.round(width * dpr)
  const h = Math.round(height * dpr)
  if (target.width !== w || target.height !== h) {
    target.width = w
    target.height = h
  }
  return { r, ctx, w, h }
}

function finish(r: DazzleRenderer, ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  copy(r, ctx, w, h)
}

function copy(r: DazzleRenderer, ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.drawImage(r.canvas, 0, r.canvas.height - h, w, h, 0, 0, w, h)
}

export interface ShipShot {
  address: string
  side?: Side
  width: number
  height: number
  dpr: number
  /** Share of windows lit. Below 0 leaves the windows out, for very small sizes. */
  fill?: number
  /** Perspective, 0 = flat elevation like a dockyard plan. */
  turn?: number
  /** Share of the height given to the reflection. */
  mirror?: number
  night?: number
  mark?: boolean
  /** Space around the ship, css px. */
  pad?: number
  /** 0 open sea .. 1 locked, to freeze a moment of the transition. */
  lock?: number
  phase?: number
  /** The ship has come home: black and white, and standing still. */
  bare?: boolean
}

/** Paint one ship, fitted to the canvas. */
export function paintShip(target: HTMLCanvasElement, shot: ShipShot) {
  const { address, side = 'starboard', width, height, dpr, fill = -1, turn = 0.0014, mirror = 0.16, pad = 2 } = shot
  const stage = begin(target, width, height, dpr)
  if (!stage) return
  const { r, ctx, w, h } = stage
  const dir = side === 'starboard' ? 1 : -1
  const depth = height * mirror
  const waterY = height - depth - (mirror > 0 ? 0 : 1)
  const flat = 1 + turn * 1000
  const mast = 446 / (1 + turn * 178)
  // Fit the length first; the height follows, and gives way only if it must.
  const reach = 1008 / (1 + turn * 1008) + 34
  let sx = (width - pad * 2) / reach
  let sy = Math.min((waterY - pad) / mast, sx * (turn > 0 ? 1.5 / flat + 0.12 : 1.02))
  if (turn > 0.0005 && sy < sx * 0.42) sx = sy / 0.42
  sy = Math.min(sy, sx * 1.6)
  const span = sx * reach
  const left = (width - span) / 2
  const bowX = dir > 0 ? left + span - 34 * sx : left + 34 * sx
  const cam: Camera = { width, height, dpr, bowX, waterY, sx, sy, turn, dir, sway: 0, trim: 0, mirror: Math.max(depth, 1) }
  const lock = shot.lock ?? 1
  const look: Look = {
    ...LOCKED,
    night: shot.night ?? 0,
    reflect: mirror > 0 ? 1 : 0,
    free: 1 - lock,
    phase: shot.phase ?? 0,
    sweep: lock >= 1 ? 1e5 : -400 + 1900 * lock,
    bare: shot.bare,
  }
  r.fit(cam)
  r.clear()
  r.setPattern(patternOf(address, side))
  let count = 0
  if (fill >= 0) {
    const lamps = litWindows(address, fill)
    r.setLights(lamps.data, lamps.count)
    count = lamps.count
  }
  if (look.night > 0) r.drawNight(cam, look)
  r.drawShip(cam, look, count, shot.mark ? pennant(address) : undefined)
  finish(r, ctx, w, h)
}

export interface SceneShot extends Aboard {
  address: string
  width: number
  height: number
  dpr: number
  /** 0 open sea .. 1 locked. Everything in between is the change itself. */
  lock: number
  /** Stripe travel, 0..1. Fades out of the picture as the lock closes. */
  phase: number
  fill: number
  night: number
  /** Css px above and below the scene that only the night reaches. Words stand there. */
  top?: number
  bottom?: number
  /** How far the hull is pulled apart, px. */
  tear?: number
}

/** The whole stage in one still: sea, ship, waterline and the hour of the day. */
export function paintScene(target: HTMLCanvasElement, shot: SceneShot) {
  const { address, width, height, dpr, lock, night, top = 0, bottom = 0 } = shot
  const stage = begin(target, width, height, dpr)
  if (!stage) return
  const { r, ctx, w, h } = stage
  const full = width < 560 ? 0.0021 : 0.0012
  const flat = 1 + full * 1000
  const tall = height - top - bottom
  const mirror = Math.min(110, tall * 0.15)
  const waterY = height - bottom - mirror
  // As tall as the picture allows, and as long as that height can carry.
  const sy = (waterY - top - 10) / (442 / (1 + full * 178))
  const length = Math.min(width * 0.9, sy * 860)
  const sx = (length * flat) / 1000
  // The rake of the bow reaches past the stem foot by about 34 units.
  const bowX = (width - length - 34 * sx) / 2 + length
  const cam: Camera = { width, height, dpr, bowX, waterY, sx, sy, turn: full * lock, dir: 1, sway: 0, trim: 0, mirror }
  const look: Look = {
    ...LOCKED,
    free: 1 - lock,
    phase: shot.phase * (1 - lock),
    sweep: lock >= 1 ? 1e5 : -400 + 1900 * lock,
    open: lock,
    reflect: lock,
    tear: shot.tear ?? 0,
    night,
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = PAINT.ink
  ctx.fillRect(0, waterY - 1, width, 1.5)
  r.fit(cam)
  r.setPattern(patternOf(address))
  const lamps = litWindows(address, shot.fill, shot)
  r.setLights(lamps.data, lamps.count)
  r.clear()
  r.drawField(cam, { ...look, night: 0 })
  r.drawNight(cam, look)
  r.drawShip(cam, look, lamps.count, pennant(address))
  ctx.save()
  if (look.open < 1 && night <= 0) {
    // The open sea keeps to the scene. What is above and below it stays flat.
    ctx.beginPath()
    ctx.rect(0, top, width, tall)
    ctx.clip()
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  copy(r, ctx, w, h)
  ctx.restore()
}

export interface FieldShot {
  address: string
  side?: Side
  width: number
  height: number
  dpr: number
  /** Ship units across the canvas. Smaller = larger stripes. */
  units?: number
  /** Ship unit at the left edge, and at the bottom edge. */
  from?: number
  base?: number
  /** How far the paint has run across, 0 black and white .. 1 painted. */
  run?: number
  night?: number
  phase?: number
  free?: number
  /** 0 full cover, 1 thinned away. */
  open?: number
  /** Keep what is already on the canvas underneath. */
  over?: boolean
}

/** Paint a flat sheet of pattern: open sea strips and virtual cards. */
export function paintField(target: HTMLCanvasElement, shot: FieldShot) {
  const { address, side = 'starboard', width, height, dpr, units = 700, from = 180, base = -20 } = shot
  const stage = begin(target, width, height, dpr)
  if (!stage) return
  const { r, ctx, w, h } = stage
  const s = width / units
  const cam: Camera = {
    width,
    height,
    dpr,
    bowX: (1000 - from) * s,
    waterY: height + base * s,
    sx: s,
    sy: s,
    turn: 0,
    dir: 1,
    sway: 0,
    trim: 0,
    mirror: 1,
  }
  const look: Look = { ...LOCKED, open: shot.open ?? 0, phase: shot.phase ?? 0, free: shot.free ?? 0, night: shot.night ?? 0 }
  const reach = units + (height / s) * 0.8
  const run = shot.run ?? 0
  r.fit(cam)
  r.clear()
  r.setPattern(patternOf(address, side))
  r.drawField(cam, look, run <= 0 ? -1e5 : from + reach * run, shot.over ? width / 2 : 0)
  if (shot.over) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    copy(r, ctx, w, h)
  } else finish(r, ctx, w, h)
}
