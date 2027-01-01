import { LETTERS } from './letters'
import { GAP, ZONES } from './Wordmark'

/** The wordmark for places SVG cannot reach: share images. Same letters, same stripes. */
export function drawWordmark(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, ink: string, paper: string, last = ink) {
  const k = height / 100
  const period = height < 40 ? 34 : 24
  let at = 0
  LETTERS.forEach((letter, i) => {
    ctx.save()
    ctx.translate(x + at * k, y)
    ctx.scale(k, k)
    const shape = new Path2D(letter.path)
    if (i === LETTERS.length - 1) {
      ctx.fillStyle = last
      ctx.fill(shape)
    } else {
      const [angle, share] = ZONES[i]
      ctx.fillStyle = paper
      ctx.fill(shape)
      ctx.clip(shape)
      ctx.rotate((angle * Math.PI) / 180)
      ctx.fillStyle = ink
      for (let s = -14; s < 14; s++) ctx.fillRect(s * period, -400, period * share, 800)
    }
    ctx.restore()
    at += letter.width + GAP
  })
}
