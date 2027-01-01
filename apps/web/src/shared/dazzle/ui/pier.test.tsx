import { isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Clock, showTime } from './Clock'
import { Dial } from './Dial'
import { Payout, type Paying } from './Payout'
import { Amounts, Another, Confirm, CopyLink, Gauge, Lines, typedAmount } from './Pier'

const html = (node: ReactNode) => renderToStaticMarkup(node)

/** The handlers of the elements a component hands back, by the name of the prop. */
function handlers(node: ReactNode, name: string): unknown[] {
  if (Array.isArray(node)) return node.flatMap((n) => handlers(n, name))
  if (!isValidElement<Record<string, unknown>>(node)) return []
  return [...(node.props[name] ? [node.props[name]] : []), ...handlers(node.props.children as ReactNode, name)]
}

describe('the clock', () => {
  afterEach(() => vi.useRealTimers())

  const face = () => {
    const set = new Map<string, string>()
    return { textContent: '' as string | null, style: { setProperty: (k: string, v: string) => void set.set(k, v) }, set }
  }

  it('counts down by the time it was given', () => {
    vi.useFakeTimers({ now: 1_000_000 })
    // The ship is ten seconds ahead of this browser.
    const now = () => Date.now() + 10_000
    const until = now() + 120_000
    const el = face()
    showTime(el, until - now(), 120_000)
    expect([el.textContent, el.set.get('--left')]).toEqual(['2:00', '1.000'])
    vi.advanceTimersByTime(90_000)
    showTime(el, until - now(), 120_000)
    expect([el.textContent, el.set.get('--left')]).toEqual(['0:30', '0.250'])
  })

  it('is never wider than full nor narrower than empty', () => {
    const el = face()
    showTime(el, 200_000, 100_000)
    expect(el.set.get('--left')).toBe('1.000')
    showTime(el, -5_000, 100_000)
    expect([el.textContent, el.set.get('--left')]).toEqual(['0:00', '0.000'])
  })

  it('is a timer that leaves room for the digits of ten minutes', () => {
    const clock = (total: number) => html(<Clock until={total} total={total} now={() => 0} />)
    expect(clock(60_000)).toContain('role="timer"')
    expect(clock(60_000)).toContain('--digits:3.38')
    expect(clock(600_000)).toContain('--digits:4.39')
  })
})

describe('the dial to turn', () => {
  it('shows its value in words and reads them aloud', () => {
    const out = html(<Dial label="Headstart" value={0.25} onChange={() => {}} says="1 minute" />)
    expect(out).toContain('--at:0.25')
    expect(out).toContain('aria-valuetext="1 minute"')
    expect(out).toMatch(/<output[^>]*>1 minute<\/output>/)
  })
})

describe('the dial to read', () => {
  const parts = [{ share: 3, name: 'easy' }, { share: 1, name: 'tight' }]

  it('fills the parts behind the handle and names the one it stands in', () => {
    const out = html(<Gauge label="Way out" says="2%" parts={parts} at={0.9} />)
    expect(out).toContain('aria-label="Way out: 2%. tight"')
    expect(out).toContain('--k:1')
    expect(out).toContain('--k:0.6000000000000001')
    expect(out).toContain('<li style="flex:1" data-here="true">tight</li>')
    expect(out).toContain('left:calc(90.00% - 8px)')
  })
})

describe('an amount of your own', () => {
  it.each([
    ['12,5', '12.5', 12.5],
    ['$ 7x', '7', 7],
    ['3.14159', '3.14159', 3.14],
    ['', '', null],
    ['1.2.3', '1.2.3', null],
  ])('reads %j', (typed, text, value) => {
    expect(typedAmount(typed)).toEqual({ text, value })
  })

  it('stands next to the ready amounts, the chosen one pressed', () => {
    const out = html(<Amounts label="How much" presets={[5, 25]} value={25} onChange={() => {}} />)
    expect(out).toContain('aria-pressed="false">$5<')
    expect(out).toContain('aria-pressed="true">$25<')
    expect(out).toContain('>Other<')
  })
})

describe('the other pieces', () => {
  it('sets names against what they come to', () => {
    expect(html(<Lines rows={[['Fee', '$0.06']]} />)).toBe('<dl class="lines"><div><dt>Fee</dt><dd>$0.06</dd></div></dl>')
  })

  it('points at another ship, saying only what is known', () => {
    const another = (gain: number | null, toHorn: number | null) =>
      html(<Another symbol="BONK" href="/v/abc" gain={gain} toHorn={toHorn} picture={<i />} />)
    const full = another(0.124, 49 * 60_000)
    expect(full).toContain('href="/v/abc"')
    expect(full).toContain('12.4% above the captain. Horn in 49 min at the latest.')
    expect(another(null, 49 * 60_000)).not.toContain('captain')
    expect(another(0.124, null)).not.toContain('Horn')
  })

  it('offers to copy a link without asking the browser for it in advance', () => {
    expect(html(<CopyLink to="/v/abc" text="Copy the link" />)).toBe('<button type="button" class="slab pale">Copy the link</button>')
  })

  it('asks for a second word', () => {
    const out = html(<Confirm yes="Sound it" onYes={() => {}} onNo={() => {}} danger>Sure?</Confirm>)
    expect(out).toContain('aria-label="Are you sure?"')
    expect(out).toContain('class="slab danger">Sound it<')
    expect(out).toContain('>Not yet<')
  })
})

describe('a payout to the virtual card', () => {
  const paying = (over: Partial<Paying> = {}): Paying => ({
    step: 'idle', due: 12.5, sum: 12.5, least: 5, card: 'live', digits: '7305', ask: vi.fn(), stop: vi.fn(), pay: vi.fn(), ...over,
  })
  const shown = (over: Partial<Paying> = {}) => html(<Payout pay={paying(over)} />)

  it('shows how far the next payout is while there is too little', () => {
    const out = shown({ due: 2, least: 5 })
    expect(out).toContain('$2.00 of $5')
    expect(out).toContain('Crew trades of $600 more make up the rest.')
    expect(out).not.toContain('<button')
  })

  it('asks before it pays, and passes on the answer', () => {
    const pay = paying()
    handlers(Payout({ pay }), 'onClick').forEach((press) => (press as () => void)())
    expect(pay.ask).toHaveBeenCalledOnce()
    const asked = paying({ step: 'asking' })
    const confirm = Payout({ pay: asked })
    expect([handlers(confirm, 'onYes'), handlers(confirm, 'onNo')]).toEqual([[asked.pay], [asked.stop]])
    expect(shown({ step: 'asking' })).toContain('>Pay out $12.50<')
  })

  it('says what happens first to a card that is missing or frozen', () => {
    expect(shown({ step: 'asking', card: 'blank', digits: null })).toContain('>Issue it and pay out<')
    const frozen = shown({ step: 'asking', card: 'frozen' })
    expect(frozen).toContain('>Unfreeze it and pay out<')
    expect(frozen).toContain('Your virtual card 7305 is frozen.')
  })

  it('follows the money to the card', () => {
    expect(shown({ step: 'issuing' })).toContain('disabled="">Issuing<')
    expect(shown({ step: 'paying' })).toContain('$12.50 is on its way to virtual card 7305.')
    expect(shown({ step: 'paying', digits: null })).toContain('on its way to your virtual card.')
    const paid = shown({ step: 'paid', due: 0 })
    expect(paid).toContain('href="/cards"')
    expect(paid).toContain('$12.50 is on virtual card 7305.')
  })

  it('keeps the button after a refused payout', () => {
    const out = shown({ step: 'failed' })
    expect(out).toContain('role="alert"')
    expect(out).toContain('>Pay out to virtual card<')
  })
})
