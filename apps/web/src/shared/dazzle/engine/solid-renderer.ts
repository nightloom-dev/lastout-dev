import { CORNERS, Instances, isSoftware, makeProgram, makeVertices, plateTexture, sendPattern, type Program } from './gl'
import { PAINT, rgb } from './paints'
import type { Pattern } from './pattern'
import { aim, type Lens } from './lens'
import { BACK_FS, LINE_FS, LINE_VS, PANE_FS, PANE_VS, PLATE_FS, PLATE_VS, QUAD_VS, SHEET_FS, SOLID_FS, SOLID_VS } from './solid-shaders'
import { breadth, buildSolid, solidLines, type Hand, type Solid } from './solid'

export interface Livery {
  starboard: Pattern
  port: Pattern
}

/** Everything about a frame that is not the camera. Lengths in css px unless it says otherwise. */
export interface Shot {
  width: number
  height: number
  dpr: number
  time: number
  /** The hull rides the swell, ship units. */
  lift: number
  /** 1 open sea: stripes run. 0 locked: they stand. */
  free: number
  phase: number
  /** Ship units the colour has run from the stern. */
  sweep: number
  /** The ship has come home and its colours are off. */
  bare?: boolean
  night: number
  /** Where night or day comes from, x and y. 1: it is night that spreads, -1: it is day. */
  wave: [x: number, y: number, what: 1 | -1]
  /** Rings that have left that place. */
  run: number
  /** Above this line the page is still in the scene before. */
  edge: number
  /** False once the page behind the canvas is dark itself. */
  ground: boolean
  /** The searchlight: x, y and radius. Radius 0 is off. */
  spot: Disc
  /** Where the searchlight stands. */
  lampAt: [number, number]
  sun: Disc
  /** Depth of the reflection. 0 leaves it out. */
  mirror: number
}

export type Disc = [x: number, y: number, radius: number]

/** The full screen of stripes. */
export interface Sheet {
  pattern: Pattern
  /** Ship units at the left edge, at the bottom edge, and per css px. */
  map: [number, number, number]
  /** 0 covers everything, 1 thinned to nothing. */
  open: number
  /** Where the thinning starts. */
  from: [number, number]
  /** x0, y0, x1, y1: inside it nothing thins. */
  keep: [number, number, number, number]
  painted: boolean
  free: number
  phase: number
}

/** Floats per window: x, y, z, along x, along z, half w, half h, round, tone, lit, size. */
export const PANE_STRIDE = 11
/** What burns in a window. The order is the shader's uLamp. */
export const LAMP = { crew: 0, captain: 1, you: 2, water: 3 } as const

const LAMPS = new Float32Array([PAINT.lamp, PAINT.white, PAINT.yours, PAINT.lampDim].flatMap(rgb))

/** Where the name is painted on the bow: x from, x to, y from, y to. */
const PLATE = [858, 948, 176, 200] as const

export class FilmRenderer {
  readonly canvas: HTMLCanvasElement
  private gl: WebGL2RenderingContext
  private programs!: Record<'back' | 'sheet' | 'solid' | 'line' | 'pane' | 'plate', Program>
  private quad!: WebGLVertexArrayObject
  private solid!: { vao: WebGLVertexArrayObject; mesh: Solid }
  private lines!: { vao: WebGLVertexArrayObject; count: number }
  private panes!: Instances
  private paneCount = 0
  private windowCount = 0
  private plate!: { vao: WebGLVertexArrayObject; count: number; texture: WebGLTexture | null }
  private name = ''

  /** `card`: draw with a graphics card or not at all. */
  constructor(canvas: HTMLCanvasElement, card = false) {
    this.canvas = canvas
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      depth: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('WebGL2 is not available')
    if (card && isSoftware(gl)) throw new Error('There is no graphics card')
    this.gl = gl
    this.setup()
  }

  /** Rebuild everything, on start and after a lost context comes back. */
  setup() {
    const gl = this.gl
    this.programs = {
      back: makeProgram(gl, QUAD_VS, BACK_FS),
      sheet: makeProgram(gl, QUAD_VS, SHEET_FS),
      solid: makeProgram(gl, SOLID_VS, SOLID_FS),
      line: makeProgram(gl, LINE_VS, LINE_FS),
      pane: makeProgram(gl, PANE_VS, PANE_FS),
      plate: makeProgram(gl, PLATE_VS, PLATE_FS),
    }
    this.quad = makeVertices(gl, CORNERS, [2])

    const mesh = buildSolid()
    this.solid = { vao: makeVertices(gl, mesh.data, [3, 3]), mesh }

    const lines: number[] = []
    for (const l of solidLines()) {
      const v = (end: number, side: number) => lines.push(...l.a, ...l.b, end, side, l.width)
      for (const [end, side] of [[0, -1], [1, -1], [0, 1], [0, 1], [1, -1], [1, 1]] as const) v(end, side)
    }
    this.lines = { vao: makeVertices(gl, new Float32Array(lines), [3, 3, 3]), count: lines.length / 9 }

    this.panes = new Instances(gl, [3, 4, 4])

    // The plate follows the hull, a little proud of it.
    const plate: number[] = []
    const [x0, x1, y0, y1] = PLATE
    const cols = 12
    for (const hand of [1, -1] as Hand[]) {
      const put = (i: number, top: boolean) => {
        const x = x0 + ((x1 - x0) * i) / cols
        const y = top ? y1 : y0
        plate.push(x, y, hand * (breadth(x, y) + 0.7), hand > 0 ? i / cols : 1 - i / cols, top ? 0 : 1)
      }
      for (let i = 0; i < cols; i++) {
        for (const [step, top] of [[0, false], [1, false], [0, true], [0, true], [1, false], [1, true]] as const) put(i + step, top)
      }
    }
    this.plate = { vao: makeVertices(gl, new Float32Array(plate), [3, 2]), count: plate.length / 5, texture: null }
    if (this.name) this.setName(this.name)
    gl.bindVertexArray(null)

    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthFunc(gl.LEQUAL)
  }

  /** Lights. The first `windows` of them are on the ship and show in the water too. */
  setPanes(data: Float32Array, count: number, windows: number) {
    this.panes.set(data, count)
    this.paneCount = count
    this.windowCount = windows
  }

  /** Letter the bow. Call it again once the web font is there. */
  setName(text: string) {
    const gl = this.gl
    this.name = text
    if (this.plate.texture) gl.deleteTexture(this.plate.texture)
    const width = 2048
    this.plate.texture = plateTexture(gl, text, width, Math.round((width * (PLATE[3] - PLATE[2])) / (PLATE[1] - PLATE[0]) / 1.12))
  }

  /** A picture: what is behind, the curtain, the ship. Leave out what is not in it. */
  draw(shot: Shot, lens: Lens | null, livery: Livery, sheet: Sheet | null) {
    const gl = this.gl
    const w = Math.max(1, Math.round(shot.width * shot.dpr))
    const h = Math.max(1, Math.round(shot.height * shot.dpr))
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 0)
    gl.depthMask(true)
    gl.disable(gl.SCISSOR_TEST)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    if (shot.edge > 0) {
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(0, 0, w, Math.max(0, h - Math.round(shot.edge * shot.dpr)))
    }
    gl.disable(gl.DEPTH_TEST)
    if (lens) this.drawBack(lens, shot)
    if (sheet && sheet.open < 1) this.drawSheet(shot, sheet)
    if (!lens) return
    gl.enable(gl.DEPTH_TEST)
    if (shot.mirror > 0) {
      this.drawShip(lens, shot, livery, -1)
      gl.clear(gl.DEPTH_BUFFER_BIT)
    }
    this.drawShip(lens, shot, livery, 1)
  }

  private begin(p: Program, lens: Lens, shot: Shot, flip: 1 | -1) {
    const gl = this.gl
    const [fx, fz] = aim(lens.heading)
    gl.useProgram(p.id)
    gl.uniform2f(p.at('uCanvas'), shot.width, shot.height)
    gl.uniform2f(p.at('uBox'), shot.width, shot.height)
    gl.uniform1f(p.at('uDpr'), shot.dpr)
    gl.uniform3fv(p.at('uEye'), lens.eye)
    gl.uniform2f(p.at('uAim'), fx, fz)
    gl.uniform1f(p.at('uFocal'), lens.focal)
    gl.uniform2f(p.at('uCentre'), lens.cx, lens.horizon)
    gl.uniform1f(p.at('uFlip'), flip)
    gl.uniform1f(p.at('uLift'), shot.lift)
    gl.uniform1f(p.at('uTime'), shot.time)
    gl.uniform1f(p.at('uNight'), shot.night)
    gl.uniform3fv(p.at('uWave'), shot.wave)
    gl.uniform1f(p.at('uRun'), shot.run)
    gl.uniform3fv(p.at('uSpot'), shot.spot)
    gl.uniform1f(p.at('uMirror'), flip < 0 ? shot.mirror : 0)
    gl.uniform1f(p.at('uFoot'), lens.horizon)
    gl.uniform3fv(p.at('uInk'), rgb(PAINT.ink))
    gl.uniform3fv(p.at('uHullNight'), rgb(PAINT.hullNight))
  }

  private drawBack(lens: Lens, shot: Shot) {
    const gl = this.gl
    const p = this.programs.back
    this.begin(p, lens, shot, 1)
    gl.uniform3fv(p.at('uNightColor'), rgb(PAINT.night))
    gl.uniform3fv(p.at('uBeamColor'), rgb(PAINT.glass))
    gl.uniform1f(p.at('uGround'), shot.ground ? 1 : 0)
    gl.uniform2fv(p.at('uLampAt'), shot.lampAt)
    gl.uniform1f(p.at('uHorizon'), lens.horizon)
    gl.uniform1f(p.at('uLine'), 1.5)
    gl.uniform3fv(p.at('uSun'), shot.sun)
    gl.uniform3fv(p.at('uSunColor'), rgb(PAINT.blush))
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  private drawSheet(shot: Shot, sheet: Sheet) {
    const gl = this.gl
    const p = this.programs.sheet
    gl.useProgram(p.id)
    sendPattern(gl, p, sheet.pattern)
    gl.uniform2f(p.at('uBox'), shot.width, shot.height)
    gl.uniform1f(p.at('uDpr'), shot.dpr)
    gl.uniform3fv(p.at('uMap'), sheet.map)
    gl.uniform1f(p.at('uOpen'), sheet.open)
    gl.uniform2fv(p.at('uFrom'), sheet.from)
    gl.uniform4fv(p.at('uKeep'), sheet.keep)
    gl.uniform1f(p.at('uPainted'), sheet.painted ? 1 : 0)
    gl.uniform1f(p.at('uFree'), sheet.free)
    gl.uniform1f(p.at('uPhase'), sheet.phase)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  private drawShip(lens: Lens, shot: Shot, livery: Livery, flip: 1 | -1) {
    const gl = this.gl
    const s = this.programs.solid
    this.begin(s, lens, shot, flip)
    gl.uniform1f(s.at('uSweep'), shot.sweep)
    gl.uniform1f(s.at('uBare'), shot.bare ? 1 : 0)
    gl.uniform1f(s.at('uPhase'), shot.phase)
    gl.uniform1f(s.at('uFree'), shot.free)
    gl.bindVertexArray(this.solid.vao)
    sendPattern(gl, s, livery.starboard)
    gl.drawArrays(gl.TRIANGLES, ...this.solid.mesh.starboard)
    sendPattern(gl, s, livery.port)
    gl.drawArrays(gl.TRIANGLES, ...this.solid.mesh.port)

    if (flip > 0) {
      const l = this.programs.line
      this.begin(l, lens, shot, flip)
      gl.bindVertexArray(this.lines.vao)
      gl.drawArrays(gl.TRIANGLES, 0, this.lines.count)
      if (this.plate.texture && shot.free < 1) {
        const p = this.programs.plate
        this.begin(p, lens, shot, flip)
        gl.uniform1f(p.at('uSweep'), shot.sweep)
        gl.uniform3fv(p.at('uWhite'), rgb(PAINT.white))
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, this.plate.texture)
        gl.uniform1i(p.at('uText'), 0)
        gl.bindVertexArray(this.plate.vao)
        gl.drawArrays(gl.TRIANGLES, 0, this.plate.count)
      }
    }
    if (this.paneCount) {
      const p = this.programs.pane
      this.begin(p, lens, shot, flip)
      gl.uniform1f(p.at('uSweep'), shot.sweep)
      gl.uniform3fv(p.at('uLamp'), LAMPS)
      gl.uniform3fv(p.at('uGlass'), rgb(PAINT.glass))
      gl.depthMask(false)
      this.panes.draw(flip > 0 ? this.paneCount : this.windowCount)
      gl.depthMask(true)
    }
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
