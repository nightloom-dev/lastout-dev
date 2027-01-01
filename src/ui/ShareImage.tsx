import { useEffect, useState } from 'react'
import { factsOf, stakeOf, type Voyage } from '../data/voyage'
import { usd } from '../data/words'
import { PAINT } from '../engine/paints'
import { paintShip } from '../engine/still'
import { useFonts } from './hooks'
import { drawWordmark } from './wordmark-canvas'

const SHARE_WIDTH = 1200
const SHARE_HEIGHT = 675

const DISPLAY = '"Anybody Variable", "Arial Black", sans-serif'

/** Previews and embeds run in a frame that refuses downloads. No button there that does nothing. */
const FRAMED = window.self !== window.top

/** The picture a captain posts. Everything on it can be checked on the voyage page. */
function drawShare(canvas: HTMLCanvasElement, voyage: Voyage) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.width = SHARE_WIDTH
  canvas.height = SHARE_HEIGHT
  ctx.fillStyle = PAINT.fog
  ctx.fillRect(0, 0, SHARE_WIDTH, SHARE_HEIGHT)

  const ship = document.createElement('canvas')
  const width = 860
  const height = 590
  paintShip(ship, { address: voyage.address, width, height, dpr: 1, turn: 0.0013, mirror: 0.17, fill: factsOf(voyage, Date.now()).fill, mark: true, pad: 6 })
  const x = SHARE_WIDTH - width - 14
  const y = SHARE_HEIGHT - height - 14
  ctx.fillStyle = PAINT.ink
  ctx.fillRect(0, y + height * 0.83 - 1, SHARE_WIDTH, 2)
  ctx.drawImage(ship, x, y)

  ctx.fillStyle = PAINT.ink
  ctx.textBaseline = 'alphabetic'
  // The ticker is always the same height: long names get narrower letters, not smaller ones.
  const steps = ['extra-expanded', 'expanded', 'semi-expanded', 'normal', 'semi-condensed', 'condensed']
  const font = (step: string) => `900 ${step} 190px ${DISPLAY}`
  const step = steps.find((s) => {
    ctx.font = font(s)
    return ctx.measureText(voyage.symbol).width <= 900
  })
  ctx.font = font(step ?? 'condensed')
  ctx.fillText(voyage.symbol, 38, 172)

  ctx.font = `800 expanded 31px ${DISPLAY}`
  ctx.fillText(`${usd(stakeOf(voyage))} is locked.`, 42, 236)
  ctx.fillText('The captain', 42, 274)
  ctx.fillText('leaves last.', 42, 312)

  // Kept clear of the reflection: words never sit on paint.
  drawWordmark(ctx, 42, SHARE_HEIGHT - 66, 26, PAINT.ink, PAINT.white)
}

export function ShareImage({ voyage }: { voyage: Voyage }) {
  const fonts = useFonts()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!fonts) return
    let live = true
    let made: string | null = null
    const canvas = document.createElement('canvas')
    drawShare(canvas, voyage)
    canvas.toBlob((blob) => {
      if (!blob || !live) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    }, 'image/png')
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [voyage, fonts])

  return (
    <figure className="share-image">
      {url ? (
        <img src={url} width={SHARE_WIDTH} height={SHARE_HEIGHT} alt={`${voyage.symbol} ship in dazzle paint. ${usd(stakeOf(voyage))} locked, the captain leaves last.`} />
      ) : (
        <div className="share-wait" />
      )}
      <figcaption>
        {url && !FRAMED && (
          <a className="slab" href={url} download={`lastout-${voyage.symbol.toLowerCase()}.png`}>
            Save picture
          </a>
        )}
        <span className="small">
          1200 by 675, drawn in your browser. {FRAMED ? 'Save it' : 'You can also save it'} from the picture’s own menu.
        </span>
      </figcaption>
    </figure>
  )
}
