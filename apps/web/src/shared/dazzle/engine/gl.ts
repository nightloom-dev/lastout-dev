/** The WebGL chores both renderers share: the flat ship of the terminal and the solid one of the landing. */
import { PAINT, PAINT_ORDER, rgb } from './paints'
import { FIELD, MAX_BANDS, MAX_CUTS, MAX_ZONES, type Pattern } from './pattern'

export interface Program {
  id: WebGLProgram
  at: (name: string) => WebGLUniformLocation | null
}

export function makeProgram(gl: WebGL2RenderingContext, vs: string, fs: string): Program {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`)
    }
    return shader
  }
  const id = gl.createProgram()!
  gl.attachShader(id, compile(gl.VERTEX_SHADER, vs))
  gl.attachShader(id, compile(gl.FRAGMENT_SHADER, fs))
  gl.linkProgram(id)
  if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`Program: ${gl.getProgramInfoLog(id)}`)
  }
  const cache = new Map<string, WebGLUniformLocation | null>()
  return {
    id,
    at: (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(id, name))
      return cache.get(name)!
    },
  }
}

/** One buffer of floats, read as attributes 0, 1, 2… of the given sizes. */
export function makeVertices(gl: WebGL2RenderingContext, data: Float32Array, sizes: number[]): WebGLVertexArrayObject {
  const vao = gl.createVertexArray()!
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()!)
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
  const stride = sizes.reduce((a, b) => a + b, 0) * 4
  let at = 0
  sizes.forEach((size, i) => {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, at)
    at += size * 4
  })
  return vao
}

/**
 * Copies of one quad, each with its own numbers. The corners are attribute 0,
 * the numbers follow from attribute 1.
 */
export class Instances {
  readonly vao: WebGLVertexArrayObject
  private buffer: WebGLBuffer
  private capacity = 0
  private stride: number

  constructor(
    private gl: WebGL2RenderingContext,
    sizes: number[],
  ) {
    this.stride = sizes.reduce((a, b) => a + b, 0)
    this.vao = makeVertices(gl, CORNERS, [2])
    this.buffer = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    let at = 0
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(1 + i)
      gl.vertexAttribPointer(1 + i, size, gl.FLOAT, false, this.stride * 4, at)
      gl.vertexAttribDivisor(1 + i, 1)
      at += size * 4
    })
    gl.bindVertexArray(null)
  }

  set(data: Float32Array, count: number) {
    const { gl } = this
    const used = data.subarray(0, count * this.stride)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    if (used.byteLength > this.capacity) {
      gl.bufferData(gl.ARRAY_BUFFER, used, gl.DYNAMIC_DRAW)
      this.capacity = used.byteLength
    } else if (used.length) gl.bufferSubData(gl.ARRAY_BUFFER, 0, used)
  }

  draw(count: number) {
    this.gl.bindVertexArray(this.vao)
    this.gl.drawArraysInstanced(this.gl.TRIANGLE_STRIP, 0, 4, count)
  }
}

export const CORNERS = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1])

export const PAINTS = new Float32Array(PAINT_ORDER.flatMap((name) => rgb(PAINT[name])))

interface Packed {
  cut: Float32Array
  zone: [Float32Array, Float32Array, Float32Array]
  band: [Float32Array, Float32Array]
}

const packed = new WeakMap<Pattern, Packed>()

function pack(pattern: Pattern): Packed {
  const known = packed.get(pattern)
  if (known) return known
  const zones = () => new Float32Array(MAX_ZONES * 4)
  const bands = () => new Float32Array(MAX_BANDS * 4)
  const out: Packed = { cut: new Float32Array(MAX_CUTS * 4), zone: [zones(), zones(), zones()], band: [bands(), bands()] }
  pattern.cuts.forEach((c, i) => out.cut.set([c.at, c.slope, c.bend, c.wobble], i * 4))
  pattern.zones.forEach((z, i) => {
    out.zone[0].set([FIELD[z.field], z.angle, z.period, z.duty], i * 4)
    out.zone[1].set([z.a, z.b, z.drift, z.taper], i * 4)
    out.zone[2].set([z.ox, z.oy, z.e1, z.e2], i * 4)
  })
  pattern.bands.forEach((b, i) => {
    out.band[0].set([b.x, b.y, b.angle, b.half], i * 4)
    out.band[1].set([b.bend, b.shift, 0, 0], i * 4)
  })
  packed.set(pattern, out)
  return out
}

/** Give a pattern to the program in use. */
export function sendPattern(gl: WebGL2RenderingContext, p: Program, pattern: Pattern) {
  const { cut, zone, band } = pack(pattern)
  gl.uniform1i(p.at('uCutCount'), pattern.cuts.length)
  gl.uniform1i(p.at('uBandCount'), pattern.bands.length)
  gl.uniform4fv(p.at('uCut'), cut)
  gl.uniform4fv(p.at('uZoneA'), zone[0])
  gl.uniform4fv(p.at('uZoneB'), zone[1])
  gl.uniform4fv(p.at('uZoneC'), zone[2])
  gl.uniform4fv(p.at('uBandA'), band[0])
  gl.uniform4fv(p.at('uBandB'), band[1])
  gl.uniform3fv(p.at('uPaint'), PAINTS)
}

/**
 * Letters on a flat plate, because words never sit on the pattern. Red channel:
 * letters. Alpha: the plate. The word is stretched to the width it is given.
 */
export function plateTexture(gl: WebGL2RenderingContext, text: string, width: number, height: number): WebGLTexture | null {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#000'
  ctx.fillRect(4, 4, width - 8, height - 8)
  ctx.font = `900 ${Math.round(height * 0.883)}px "Anybody Variable", "Arial Black", sans-serif`
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'center'
  const stretch = (width * 0.88) / ctx.measureText(text).width
  ctx.translate(width / 2, height * 0.8)
  ctx.scale(stretch, 1)
  ctx.fillStyle = '#f00'
  ctx.fillText(text, 0, 0)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  // Seen at a slant, a plain mipmap would turn the word to mush.
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
  if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  return texture
}

/** No graphics card: the processor draws every pixel, and a frame costs the page more time than it has. */
export function isSoftware(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)
}
