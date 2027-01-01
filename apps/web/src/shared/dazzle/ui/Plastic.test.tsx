import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paintField, type FieldShot } from '../engine/still'
import { easeInOut } from '../stage/tween'
import { Headline } from './Headline'
import { NoPaint, ShipPicture } from './Pictures'
import { CardPicture, Plastic, type PlasticState } from './Plastic'

// The card decides what to paint and when. The painting itself is tested with the engine.
vi.mock('../engine/still', async (original) => ({ ...(await original<object>()), paintField: vi.fn() }))

const ADDRESS = 'Fixture1111111111111111111111111111111111111'
const DETAILS = { number: '0000000000001234', expiry: '01/30', cvv: '987' }
const html = (state: PlasticState, rest = {}) => renderToStaticMarkup(<Plastic address={ADDRESS} state={state} back={false} {...rest} />)

describe('the words on a card', () => {
  it.each([
    ['blank', 'not issued'],
    ['waiting', 'activating'],
    ['live', '1234'],
    ['frozen', '1234'],
  ] as const)('%s says %s', (state, word) => {
    expect(html(state, { last4: '1234' })).toContain(`<b>${word}</b>`)
  })

  it('shows the details only while they are passed in', () => {
    const shown = html('live', { last4: '1234', details: DETAILS })
    for (const text of ['0000 0000 0000 1234', 'valid to 01/30', 'code 987']) expect(shown).toContain(text)
    const hidden = html('live', { last4: '1234' })
    for (const text of ['•••• •••• •••• 1234', 'valid to ••/••', 'code •••']) expect(hidden).toContain(text)
    expect(hidden).not.toMatch(/0000|01\/30|987/)
  })

  it('makes nothing up when the bank has not told a field', () => {
    expect(html('blank')).toContain('No number yet')
    const shown = html('live', { details: { number: null, expiry: null, cvv: null } })
    for (const text of ['<b>••••</b>', '•••• •••• •••• ••••', 'valid to ••/••', 'code •••']) expect(shown).toContain(text)
  })
})

describe('the picture on a card', () => {
  const shots: FieldShot[] = []
  const paint = (card: CardPicture, seconds: number) => {
    shots.length = 0
    card.paint({} as HTMLCanvasElement, 300, 190, seconds)
    return shots
  }

  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 })
    vi.mocked(paintField).mockImplementation((_, shot) => void shots.push(shot))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('runs black and white stripes until the card is switched on', () => {
    const card = new CardPicture(ADDRESS, 'waiting', false)
    const first = paint(card, 1)[0]!
    const next = paint(card, 1.04)[0]!
    expect(first).toMatchObject({ side: 'starboard', run: 0, free: 1 })
    expect(next.phase!).toBeGreaterThan(first.phase!)
  })

  it('is painted once and then left alone while nothing changes', () => {
    const card = new CardPicture(ADDRESS, 'live', false)
    expect(paint(card, 1)).toHaveLength(1)
    expect(paint(card, 1.04)).toHaveLength(0)
  })

  it('thins the front out over the back when it turns', () => {
    const card = new CardPicture(ADDRESS, 'live', false)
    paint(card, 1)
    void card.tween.to({ flip: 1 }, 620, easeInOut)
    paint(card, 1.01)
    const [rear, front] = paint(card, 1.31)
    expect(rear).toMatchObject({ side: 'port' })
    expect(front).toMatchObject({ side: 'starboard', over: true })
    expect(front!.open).toBeGreaterThan(0)
    expect(front!.open).toBeLessThan(1)
    expect(paint(card, 2).map((s) => s.side)).toEqual(['port'])
  })
})

describe('on the server', () => {
  it('does not claim that the browser cannot draw', () => {
    expect(renderToStaticMarkup(<NoPaint />)).toBe('')
  })

  it('says that a moving ship has no graphics card to be drawn with', () => {
    expect(renderToStaticMarkup(<NoPaint sails={false} />)).toMatch(/role="status">The moving ship needs a graphics card/)
    expect(renderToStaticMarkup(<NoPaint sails />)).toBe('')
  })

  it('names a picture only when it was given words', () => {
    expect(renderToStaticMarkup(<ShipPicture address={ADDRESS} label="Ship of a captain" />)).toBe('<canvas role="img" aria-label="Ship of a captain"></canvas>')
    expect(renderToStaticMarkup(<ShipPicture address={ADDRESS} />)).toBe('<canvas aria-hidden="true"></canvas>')
  })

  it('sends a headline with its first break, read aloud as one sentence', () => {
    const page = renderToStaticMarkup(<Headline as="h1" label="Last out wins" splits={[['LAST OUT', 'WINS'], ['LAST', 'OUT WINS']]} />)
    expect(page).toMatch(/^<h1 class="headline " aria-label="Last out wins">/)
    expect(page.match(/<span class="fit-line">[^<]*/g)).toEqual(['<span class="fit-line">LAST OUT', '<span class="fit-line">WINS'])
  })
})
