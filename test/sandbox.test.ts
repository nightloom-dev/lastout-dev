import { afterEach, describe, expect, it, vi } from 'vitest'
import { ASKS, BANK, BOOK, CODE_LIFE, COFFEE, DIGITS, phoneProblem, Sandbox, TEST_MONEY, TOPUP } from '../src/data/sandbox'
import { fakeBrowser } from './browser'

const NOW = Date.UTC(2026, 11, 31, 12)
const PHONE = '+44 7700 900123'
const names = (box: Sandbox) => box.events.map((e) => e.name)

afterEach(() => vi.unstubAllGlobals())

describe('the virtual card stand', () => {
  it('does nothing before the card is issued', () => {
    const box = new Sandbox()
    box.freeze()
    box.coffee(NOW)
    box.overreach(NOW)
    box.askForCode(NOW)
    box.activate()
    expect(box.topUp(25, 'fees', NOW)).toBe(false)
    expect(box).toMatchObject({ state: 'blank', balance: 0, events: [], secure: null })
  })

  it('makes an online card that works at once, with test money on it', () => {
    const box = new Sandbox()
    expect(box.issue('online', '', undefined, NOW)).toBeNull()
    expect(box).toMatchObject({ state: 'live', balance: TEST_MONEY })
    expect(names(box)).toEqual(['topup.completed', 'card.issued'])
    expect(box.issue('online', '', undefined, NOW)).toBeNull()
    expect(box.balance).toBe(TEST_MONEY)
  })

  it('takes the price and the bank’s fee, and says both', () => {
    const box = new Sandbox()
    box.issue('online', '', undefined, NOW)
    expect(box.coffee(NOW)).toBe(true)
    expect(box.balance).toBeCloseTo(TEST_MONEY - COFFEE - BANK.purchase)
    expect(box.events[0]).toMatchObject({ name: 'card.transaction', text: 'Coffee, $4.80 and $0.30 in fees' })
    expect(box.events[0].moved).toBeCloseTo(-5.1)
  })

  it('refuses what it can’t pay, and the bank still takes its fee, never below nothing', () => {
    const box = new Sandbox()
    box.issue('online', '', 5, NOW)
    for (let n = 0; n < 70; n++) box.overreach(NOW + n)
    expect(box.balance).toBe(0)
    expect(box.events[0]).toMatchObject({ refused: true, moved: -0 })
    expect(box.coffee(NOW)).toBe(false)
  })

  it('moves nothing while it is frozen', () => {
    const box = new Sandbox()
    box.issue('online', '', undefined, NOW)
    box.freeze()
    expect(box.state).toBe('frozen')
    expect([box.coffee(NOW), box.topUp(25, 'fees', NOW)]).toEqual([false, false])
    expect(box.balance).toBe(TEST_MONEY)
    expect(names(box)[0]).toBe('topup.failed')
    box.freeze()
    expect(box.coffee(NOW)).toBe(true)
  })
})

describe('top-ups', () => {
  it('have a minimum of their own for each kind, and a smaller one after the first', () => {
    const online = new Sandbox()
    online.issue('online', '', 0, NOW)
    expect(online.least).toBe(TOPUP.online.first)
    expect(online.topUp(4.99, 'fees', NOW)).toBe(false)
    expect(online.topUp(5, 'fees', NOW)).toBe(true)

    const standard = new Sandbox()
    standard.issue('standard', PHONE, 0, NOW)
    standard.activate()
    expect(standard.topUp(9, 'fees', NOW)).toBe(false)
    expect(standard.topUp(10, 'fees', NOW)).toBe(true)
    expect(standard.topUp(9, 'fees', NOW)).toBe(true)
    expect(standard.balance).toBe(19)
  })
})

describe('a standard card', () => {
  it('needs a phone number that the bank accepts', () => {
    expect(['', '12345', '+44', '+44 7700 900123', '+1 (202) 555-0143', '+44 7700 900000'].map(phoneProblem)).toEqual(['PHONE_REQUIRED', 'BAD_PHONE', 'BAD_PHONE', null, null, 'CARDHOLDER_REJECTED'])
    const box = new Sandbox()
    expect(box.issue('standard', '', undefined, NOW)).toBe('PHONE_REQUIRED')
    expect(box).toMatchObject({ state: 'blank', events: [] })
    expect(box.issue('standard', '+44 7700 900000', undefined, NOW)).toBe('CARDHOLDER_REJECTED')
    expect(box).toMatchObject({ state: 'blank' })
    expect(names(box)).toEqual(['card.failed'])
  })

  it('waits until the bank has said yes', () => {
    const box = new Sandbox()
    box.issue('standard', PHONE, undefined, NOW)
    expect(box.state).toBe('waiting')
    expect(box.coffee(NOW)).toBe(false)
    expect(box.asked(NOW + 1000)).toBe(ASKS.every - 1000)
    box.tick(NOW + ASKS.every)
    expect(box.state).toBe('waiting')
    box.tick(NOW + ASKS.every * ASKS.times)
    expect(box.state).toBe('live')
  })
})

describe('a 3-D Secure code', () => {
  it('pays once, and only while it is young', () => {
    const box = new Sandbox()
    box.issue('online', '', undefined, NOW)
    box.askForCode(NOW)
    expect(box.secure!.code).toMatch(/^\d{3} \d{3}$/)
    box.useCode(NOW + 1000)
    expect(box.secure).toBeNull()
    expect(box.balance).toBeCloseTo(TEST_MONEY - BOOK - 0.78)
    box.useCode(NOW + 2000)
    expect(box.balance).toBeCloseTo(TEST_MONEY - BOOK - 0.78)

    const late = new Sandbox()
    late.issue('online', '', undefined, NOW)
    late.askForCode(NOW)
    late.useCode(NOW + CODE_LIFE)
    expect(late.balance).toBe(TEST_MONEY)
    late.tick(NOW + CODE_LIFE)
    expect(late.secure).toBeNull()
  })
})

describe('what is written down', () => {
  it('never holds a code or a number of the card', () => {
    const { store } = fakeBrowser()
    const box = new Sandbox(true)
    box.issue('online', '', undefined, NOW)
    box.askForCode(NOW)
    const { code } = box.secure!
    const text = store.get('lastout.card')!
    expect(text).toContain('card.otp')
    for (const secret of [code, code.replace(' ', ''), 'secure']) expect(text).not.toContain(secret)
    expect(text).not.toMatch(/\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}/)
    expect(text).toContain(DIGITS)
  })

  it('brings the card back after a reload, without the code', () => {
    fakeBrowser()
    const box = new Sandbox(true)
    box.issue('online', '', undefined, NOW)
    box.coffee(NOW)
    box.askForCode(NOW)
    const again = new Sandbox(true)
    expect(again).toMatchObject({ state: 'live', balance: box.balance, secure: null })
    expect(again.events.map((e) => e.id)).toEqual(box.events.map((e) => e.id))
    again.coffee(NOW)
    expect(new Set(again.events.map((e) => e.id)).size).toBe(again.events.length)
  })

  it('has its signature checked, every event of it', async () => {
    const box = new Sandbox()
    box.issue('online', '', undefined, NOW)
    box.coffee(NOW)
    await vi.waitFor(() => expect(box.events.every((e) => e.checked)).toBe(true))
  })
})
