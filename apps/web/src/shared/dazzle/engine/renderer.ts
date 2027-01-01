import { CORNERS, Instances, makeProgram, makeVertices, PAINTS, plateTexture, sendPattern, type Program } from './gl'
import { PAINT, rgb } from './paints'
import type { Pattern } from './pattern'
import {
  FIELD_FS,
  FIELD_VS,
  LIGHT_FS,
  LIGHT_VS,
  MARK_FS,
  MARK_VS,
  MESH_FS,
  MESH_VS,
  NIGHT_FS,
  ROPE_FS,
  ROPE_VS,
} from './shaders'
import { buildMesh, shipParts, shipRopes } from './ship'

/** Where the ship stands on the canvas. All lengths in CSS pixels. */
export interface Camera {
  width: number
  height: number
  dpr: number
  /** Foot of the stem, on the waterline. */
  bowX: number
  waterY: number
  /** Pixels per ship unit at the bow. */
  sx: number
  sy: number
  /** Perspective. 0 is a flat elevation, 0.0016 a towering bow. */
  turn: number
  /** 1: bow to the right (starboard). -1: bow to the left (port). */
  dir: 1 | -1
  sway: number
  trim: number
  /** How deep the reflection runs, css px. */
  mirror: number
}

/** The state of the paint. */
export interface Look {
  /** 1 open sea: stripes run. 0 locked: they stand. */
  free: number
  /** Stripe travel. Whole numbers are the scheme as painted. */
  phase: number
  /** Ship units the colour has run from the stern. */
  sweep: number
  /** The ship has come home and its colours are off. */
  bare?: boolean
  /** Background stripes: 0 cover everything, 1 thinned to nothing. */
  open: number
  night: number
  time: number
  /** Betrayal: how far the hull tears apart, px. */
  tear: number
  reflect: number
}

export const LOCKED: Look = {
  free: 0,
  phase: 0,
  sweep: 1e5,
  open: 1,
  night: 0,
  time: 0,
  tear: 0,
  reflect: 1,
}

/** Floats per light: x, y, depth, round, half w, half h, grow, tone, lit, alpha, dx, dy */
export const LIGHT_STRIDE = 12
export const TONE = { lamp: 0, captain: 1, you: 2, dim: 3 } as const

export class DazzleRenderer {
  readonly canvas: HTMLCanvasElement
  private gl: WebGL2RenderingContext
  private programs!: Record<'field' | 'night' | 'mesh' | 'rope' | 'light' | 'mark', Program>
  private quad!: WebGLVertexArrayObject
  private mesh!: { vao: WebGLVertexArrayObject; count: number }
  private rope!: { vao: WebGLVertexArrayObject; count: number }
  private lights!: Instances
  private marks = new Map<string, WebGLTexture>()
  private current: Pattern | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('WebGL2 is not available')
    this.gl = gl
    this.setup()
  }

  /** Rebuild everything, on start and after a lost context comes back. */
  setup() {
    const gl = this.gl
    this.programs = {
      field: makeProgram(gl, FIELD_VS, FIELD_FS),
      night: makeProgram(gl, FIELD_VS, NIGHT_FS),
      mesh: makeProgram(gl, MESH_VS, MESH_FS),
      rope: makeProgram(gl, ROPE_VS, ROPE_FS),
      light: makeProgram(gl, LIGHT_VS, LIGHT_FS),
      mark: makeProgram(gl, MARK_VS, MARK_FS),
    }
    this.marks.clear()
    this.current = null

    this.quad = makeVertices(gl, CORNERS, [2])
    const mesh = buildMesh(shipParts())
    this.mesh = { vao: makeVertices(gl, mesh.data, [4]), count: mesh.count }

    const ropeData: number[] = []
    for (const r of shipRopes()) {
      const ends = [...r.a, ...r.b]
      const v = (end: number, side: number) => [...ends, end, side, r.width, r.depth]
      ropeData.push(...v(0, -1), ...v(1, -1), ...v(0, 1), ...v(0, 1), ...v(1, -1), ...v(1, 1))
    }
    this.rope = { vao: makeVertices(gl, new Float32Array(ropeData), [4, 4]), count: ropeData.length / 8 }
    this.lights = new Instances(gl, [4, 4, 4])
    gl.bindVertexArray(null)

    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  resize(cam: Camera) {
    const w = Math.max(1, Math.round(cam.width * cam.dpr))
    const h = Math.max(1, Math.round(cam.height * cam.dpr))
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    this.gl.viewport(0, 0, w, h)
  }

  /** Like resize, but the canvas only ever grows. For a renderer shared by many small pictures. */
  fit(cam: Camera) {
    const w = Math.max(1, Math.round(cam.width * cam.dpr))
    const h = Math.max(1, Math.round(cam.height * cam.dpr))
    if (this.canvas.width < w) this.canvas.width = w
    if (this.canvas.height < h) this.canvas.height = h
    this.gl.viewport(0, 0, w, h)
  }

  clear() {
    this.gl.clearColor(0, 0, 0, 0)
    this.gl.clear(this.gl.COLOR_BUFFER_BIT)
  }

  setPattern(pattern: Pattern) {
    if (this.current === pattern) return
    this.current = pattern
    const gl = this.gl
    for (const p of [this.programs.field, this.programs.mesh]) {
      gl.useProgram(p.id)
      sendPattern(gl, p, pattern)
    }
    gl.useProgram(this.programs.light.id)
    gl.uniform3fv(this.programs.light.at('uPaint'), PAINTS)
  }

  /** Use a program and give it the camera and the hour of the day. */
  private begin(p: Program, cam: Camera, look: Look) {
    const gl = this.gl
    gl.useProgram(p.id)
    gl.uniform2f(p.at('uCanvas'), cam.width, cam.height)
    gl.uniform2f(p.at('uBow'), cam.bowX, cam.waterY)
    gl.uniform2f(p.at('uScale'), cam.sx, cam.sy)
    gl.uniform1f(p.at('uTurn'), cam.turn)
    gl.uniform1f(p.at('uDir'), cam.dir)
    gl.uniform1f(p.at('uSway'), cam.sway)
    gl.uniform1f(p.at('uTrim'), cam.trim)
    gl.uniform1f(p.at('uFlip'), 1)
    gl.uniform1f(p.at('uShift'), 0)
    gl.uniform1f(p.at('uDpr'), cam.dpr)
    gl.uniform1f(p.at('uNight'), look.night)
    gl.uniform2f(p.at('uNightBox'), cam.width, cam.height)
    gl.uniform3fv(p.at('uHullNight'), rgb(PAINT.hullNight))
    gl.uniform2f(p.at('uSlice'), -1e4, 1e4)
    gl.uniform1f(p.at('uPhase'), look.phase)
    gl.uniform1f(p.at('uFree'), look.free)
  }

  /** A flat sheet of pattern over the whole canvas. Unpainted unless told how far the paint has run. */
  drawField(cam: Camera, look: Look, sweep = -1e5, openFrom = cam.bowX) {
    if (look.open >= 1) return
    const gl = this.gl
    const p = this.programs.field
    this.begin(p, cam, look)
    gl.uniform1f(p.at('uOpen'), look.open)
    gl.uniform1f(p.at('uOpenFrom'), openFrom)
    gl.uniform1f(p.at('uSweep'), sweep)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  drawNight(cam: Camera, look: Look) {
    if (look.night <= 0) return
    const gl = this.gl
    const p = this.programs.night
    this.begin(p, cam, look)
    gl.uniform3fv(p.at('uNightColor'), rgb(PAINT.night))
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  setLights(data: Float32Array, count: number) {
    this.lights.set(data, count)
  }

  /**
   * The ship: hull, ropes, pennant, lights. Drawn whole, or as slices when the
   * hull tears. The reflection is the same drawing, flipped and sliced.
   */
  drawShip(cam: Camera, look: Look, lightCount: number, mark?: string) {
    if (look.reflect > 0) this.drawReflection(cam, look, lightCount)
    if (look.tear > 0.25) {
      const slices = 9
      const top = cam.waterY - cam.sy * 500
      const step = (cam.waterY - top) / slices
      for (let i = 0; i < slices; i++) {
        const lean = ((i * 7) % 5) / 2 - 1
        const from = i === 0 ? -1e4 : top + i * step
        const to = i === slices - 1 ? 1e4 : top + (i + 1) * step
        this.pass(cam, look, lightCount, { flip: 1, from, to, shift: lean * look.tear, ripple: 0, mark })
      }
      return
    }
    this.pass(cam, look, lightCount, { flip: 1, from: -1e4, to: 1e4, shift: 0, ripple: 0, mark })
  }

  private drawReflection(cam: Camera, look: Look, lightCount: number) {
    const slices = Math.max(6, Math.round(cam.mirror / 9))
    let y = cam.waterY + 3
    for (let i = 0; i < slices; i++) {
      const k = i / slices
      const pitch = 5 + (cam.mirror / slices - 5) * 2 * k
      const wave = Math.sin(look.time * (0.7 + 0.3 * k) + i * 1.7)
      const thick = pitch * (0.74 - 0.62 * k) * look.reflect * (0.88 + 0.12 * wave)
      if (thick > 0.3) {
        this.pass(cam, look, lightCount, {
          flip: -1,
          from: y,
          to: y + thick,
          shift: wave * (1.5 + 7 * k),
          ripple: 0,
        })
      }
      y += pitch
    }
  }

  private pass(
    cam: Camera,
    look: Look,
    lightCount: number,
    o: { flip: number; from: number; to: number; shift: number; ripple: number; mark?: string },
  ) {
    const gl = this.gl
    const aim = (p: Program) => {
      this.begin(p, cam, look)
      gl.uniform1f(p.at('uFlip'), o.flip)
      gl.uniform1f(p.at('uShift'), o.shift)
      gl.uniform2f(p.at('uSlice'), o.from, o.to)
    }
    if (o.flip > 0) {
      const r = this.programs.rope
      aim(r)
      gl.uniform3fv(r.at('uRope'), rgb(PAINT.ink))
      gl.uniform1f(r.at('uSweep'), look.sweep)
      gl.bindVertexArray(this.rope.vao)
      gl.drawArrays(gl.TRIANGLES, 0, this.rope.count)
    }
    const m = this.programs.mesh
    aim(m)
    gl.uniform1f(m.at('uSweep'), look.sweep)
    gl.uniform1f(m.at('uBare'), look.bare ? 1 : 0)
    gl.uniform1f(m.at('uRipple'), o.ripple)
    gl.bindVertexArray(this.mesh.vao)
    gl.drawArrays(gl.TRIANGLES, 0, this.mesh.count)

    if (o.mark && o.flip > 0) this.drawMark(aim, look, o.mark)

    if (lightCount > 0) {
      const l = this.programs.light
      aim(l)
      gl.uniform3fv(l.at('uLamp'), [
        ...rgb(PAINT.lamp),
        ...rgb(PAINT.white),
        ...rgb(PAINT.yours),
        ...rgb(PAINT.lampDim),
      ])
      gl.uniform3fv(l.at('uGlass'), rgb(PAINT.glass))
      gl.uniform1f(l.at('uSweep'), look.sweep)
      this.lights.draw(lightCount)
    }
  }

  private drawMark(aim: (p: Program) => void, look: Look, text: string) {
    const gl = this.gl
    let texture = this.marks.get(text)
    if (!texture) {
      const made = plateTexture(gl, text, 1024, 256)
      if (!made) return
      texture = made
      if (this.marks.size >= 24) {
        const [oldest, unused] = this.marks.entries().next().value!
        gl.deleteTexture(unused)
        this.marks.delete(oldest)
      }
      this.marks.set(text, texture)
    }
    const p = this.programs.mark
    aim(p)
    gl.uniform4f(p.at('uMark'), 872, 158, 952, 194)
    gl.uniform3fv(p.at('uMarkFill'), rgb(PAINT.ink))
    gl.uniform3fv(p.at('uMarkEdge'), rgb(PAINT.white))
    gl.uniform1f(p.at('uSweep'), look.sweep)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(p.at('uText'), 0)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
