import { useCallback, useEffect, useRef } from 'react'
import { CARD_PLAN, paintField } from '../engine/still'
import { glideTo } from '../stage/pace'
import { easeInOut, easeOut, linear, Tweener } from '../stage/tween'
import { pixelRatio, useFrames, useSize, useStill } from './hooks'
import { Wordmark } from './Wordmark'
import './plastic.css'

/** blank: not issued. waiting: issued, but the bank has not switched it on yet. */
export type PlasticState = 'blank' | 'waiting' | 'live' | 'frozen'

/** What only the holder may see. Shown while it is passed in and kept nowhere: not in state, not in a log. */
export interface PlasticDetails {
  number: string | null
  expiry: string | null
  cvv: string | null
}

interface Values {
  phase: number
  free: number
  run: number
  night: number
  flip: number
}

/** Nothing is settled yet: the stripes run. */
const isRaw = (state: PlasticState) => state === 'blank' || state === 'waiting'

/** What the picture of the card is doing. Lives outside React's render cycle. */
export class CardPicture {
  readonly values: Values
  readonly tween: Tweener<Values>
  speed: number
  dirty = true
  private last = 0

  constructor(
    public address: string,
    public state: PlasticState,
    back: boolean,
  ) {
    const blank = isRaw(state)
    this.values = { phase: blank ? 0.3 : 0, free: blank ? 1 : 0, run: blank ? 0 : 1, night: state === 'frozen' ? 1 : 0, flip: back ? 1 : 0 }
    this.tween = new Tweener(this.values)
    this.speed = blank ? 0.12 : 0
  }

  paint(canvas: HTMLCanvasElement, width: number, height: number, seconds: number) {
    const { values: v, tween } = this
    const dt = this.last ? Math.min(0.05, seconds - this.last) : 0
    this.last = seconds
    v.phase += this.speed * dt
    const busy = tween.busy
    tween.tick(seconds * 1000)
    if (!busy && !this.speed && !this.dirty) return
    this.dirty = false
    const shot = {
      address: this.address,
      width,
      height,
      dpr: pixelRatio(2),
      ...CARD_PLAN,
      phase: v.phase,
      free: v.free,
      run: v.run,
      night: v.night,
    }
    if (v.flip > 0) paintField(canvas, { ...shot, side: 'port' })
    if (v.flip < 1) paintField(canvas, { ...shot, side: 'starboard', open: v.flip, over: v.flip > 0 })
  }
}

interface Props {
  address: string
  state: PlasticState
  back: boolean
  /** The last four digits, if the bank has told them. */
  last4?: string | null
  /** The number and the code are being looked at. Leave out at any other time. */
  details?: PlasticDetails | null
  className?: string
}

/**
 * The virtual card. It has the same three states as a ship:
 *
 *   blank    not issued, or the bank has not switched it on. Black and white stripes run.
 *   live     the stripes stand and the colour of the voyage has run across.
 *   frozen   night.
 *
 * Front is the starboard side of the voyage, back is the port side. The card
 * does not spin: the front thins out, stripe by stripe, and the back is there.
 */
export function Plastic({ address, state, back, last4, details, className = '' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = useSize(ref)
  const still = useStill()
  const held = useRef<CardPicture | null>(null)
  held.current ??= new CardPicture(address, state, back)

  const paint = useCallback(
    (seconds: number) => {
      if (ref.current && width && height) held.current?.paint(ref.current, width, height, seconds)
    },
    [width, height],
  )

  useEffect(() => {
    const card = held.current!
    const { tween, values } = card
    if (address !== card.address) {
      card.address = address
      if (state === 'live' && !still) {
        tween.set({ run: 0 })
        void tween.to({ run: 1 }, 700, easeInOut)
      }
    }
    if (state !== card.state) {
      if (isRaw(card.state) && !isRaw(state)) {
        card.speed = 0
        void tween.to({ phase: glideTo(values.phase), free: 0 }, still ? 1 : 900, easeOut)
        void tween.to({ run: 1 }, still ? 1 : 900, easeInOut, still ? 0 : 650)
      } else if (!isRaw(card.state) && isRaw(state)) {
        void tween.to({ run: 0 }, still ? 1 : 500, easeInOut)
        void tween.to({ free: 1 }, still ? 1 : 500, easeInOut)
        card.speed = still ? 0 : 0.12
      }
      void tween.to({ night: state === 'frozen' ? 1 : 0 }, still ? 1 : 900, linear)
      card.state = state
    }
    card.dirty = true
  }, [address, state, still])

  useEffect(() => {
    const card = held.current!
    card.speed = isRaw(card.state) && !still ? 0.12 : 0
  }, [still])

  useEffect(() => {
    const card = held.current!
    void card.tween.to({ flip: back ? 1 : 0 }, still ? 1 : 620, easeInOut)
    card.dirty = true
  }, [back, still, width, height])

  // The first coat goes on when the card is first seen: a new picture is always dirty.
  useFrames(ref, paint)

  const digits = last4 ?? '••••'
  const number = state === 'blank' ? 'not issued' : state === 'waiting' ? 'activating' : digits
  const masked = state === 'blank' ? 'No number yet' : `•••• •••• •••• ${digits}`
  return (
    <div className={`plastic ${className}`} data-back={back || undefined} data-state={state}>
      <canvas ref={ref} aria-hidden />
      <div className="face front" aria-hidden={back}>
        <p className="plate mark">
          <Wordmark small />
        </p>
        <p className="plate number">
          <span className="small">virtual card</span>
          <b>{number}</b>
        </p>
      </div>
      <div className="face rear" aria-hidden={!back}>
        <p className="strap">
          <b>{details?.number?.replace(/(.{4})(?=.)/g, '$1 ') ?? masked}</b>
          <span>valid to {details?.expiry ?? '••/••'}</span>
          <span>code {details?.cvv ?? '•••'}</span>
        </p>
      </div>
    </div>
  )
}
