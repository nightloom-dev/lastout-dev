/**
 * The virtual card stand. The browser plays the bank here: no card is issued and no
 * money moves. Event names, fees and limits are the ones the Cards API documents, so
 * the real client can take this module's place.
 *
 * The number, the code on the back and the 3-D Secure codes are never written down,
 * not even here: they exist only while they are being looked at.
 */
import { useSyncExternalStore } from 'react'
import { rngFrom } from '../engine/random'
import { keep, onKept, readKept } from './keep'
import { cents } from './money'
import { checked } from './signature'
import { exact, usd } from './words'

export type CardKind = 'online' | 'standard'
/** blank: not issued. waiting: issued, but the bank has not switched it on yet. */
export type CardState = 'blank' | 'waiting' | 'live' | 'frozen'

/** Smallest top-ups, dollars: the first one and all after it. */
export const TOPUP: Record<CardKind, { first: number; next: number }> = {
  online: { first: 5, next: 5 },
  standard: { first: 10, next: 9 },
}

/** What the bank takes, dollars and shares. */
export const BANK = { purchase: 0.3, foreign: 0.4, border: 0.01, secure: 0.2, declined: 0.1 } as const
/** From here on a person looks at a top-up first. */
export const REVIEW = 800

/** Test money a new card comes with. */
export const TEST_MONEY = 25
export const COFFEE = 4.8
export const BOOK = 18
/** What nobody can pay for with a sandbox card. */
export const SHOES = 900

/** The last four digits. The ones before them are zeros, so that nobody takes them for a real card. */
export const DIGITS = '4821'
/** How often a standard card is asked whether it is ready, ms, and how often it says no first. */
export const ASKS = { every: 30_000, times: 2 } as const
/** A 3-D Secure code works for so long, ms. */
export const CODE_LIFE = 30 * 60_000

export type EventName = 'card.issued' | 'card.failed' | 'card.transaction' | 'card.otp' | 'topup.completed' | 'topup.failed'

export interface CardEvent {
  id: number
  at: number
  name: EventName
  text: string
  /** Its signature was checked against the body. */
  checked?: boolean
  /** Dollars that left the card or came onto it. */
  moved: number
  refused?: boolean
}

/** Why a card could not be issued. The names are the ones the API answers with. */
export type Problem = 'PHONE_REQUIRED' | 'BAD_PHONE' | 'CARDHOLDER_REJECTED'

export const PROBLEMS: Record<Problem, string> = {
  PHONE_REQUIRED: 'A standard card needs a phone number: Apple Pay and Google Pay ask it for a code.',
  BAD_PHONE: 'This number is not complete. Start with + and the country code.',
  CARDHOLDER_REJECTED: 'The bank said no to this number. Try another one, or take an online card: it needs no phone.',
}

/** What the bank would say to a phone number. In the sandbox one ending in 0000 is refused, so that this can be seen. */
export function phoneProblem(phone: string): Problem | null {
  const digits = phone.replace(/[\s().-]/g, '')
  if (!digits) return 'PHONE_REQUIRED'
  if (!/^\+[1-9]\d{7,14}$/.test(digits)) return 'BAD_PHONE'
  return digits.endsWith('0000') ? 'CARDHOLDER_REJECTED' : null
}

interface Kept {
  v: 1
  kind: CardKind
  state: CardState
  since: number
  balance: number
  filled: boolean
  paint: string | null
  events: CardEvent[]
}

export class Sandbox {
  kind: CardKind = 'online'
  state: CardState = 'blank'
  /** When it was issued. */
  since = 0
  /** On the card, dollars. */
  balance = 0
  /** It has been topped up before, so the smaller minimum counts. */
  filled = false
  /** Address of the ship whose paint the card wears. Null: whichever fits best. */
  paint: string | null = null
  events: CardEvent[] = []
  /** A payment that waits for its code. */
  secure: { code: string; until: number } | null = null
  private version = 0
  private nextId = 1
  private listeners = new Set<() => void>()

  constructor(private readonly remembers = false) {
    if (remembers) this.recall()
  }

  // ------------------------------------------------------------------ the card

  /** Ask for a card. It comes with test money, or empty when fees are on their way to it. */
  issue(kind: CardKind, phone = '', money = TEST_MONEY, now = Date.now()): Problem | null {
    if (this.state !== 'blank') return null
    const problem = kind === 'standard' ? phoneProblem(phone) : null
    if (problem) {
      if (problem === 'CARDHOLDER_REJECTED') this.log(now, 'card.failed', 'The bank refused this cardholder', 0, true)
      this.changed()
      return problem
    }
    this.kind = kind
    this.since = now
    this.state = kind === 'online' ? 'live' : 'waiting'
    this.log(now, 'card.issued', kind === 'online' ? `Online virtual card ${DIGITS} is live` : `Standard virtual card ${DIGITS} is made, not yet active`)
    if (money) this.topUp(money, 'test', now)
    this.changed()
    return null
  }

  /** There is no event for this one: a standard card has to be asked, again and again. */
  activate() {
    if (this.state !== 'waiting') return
    this.state = 'live'
    this.changed()
  }

  /** The next time the bank is asked about a waiting card. */
  asked(now: number): number {
    return ASKS.every - ((now - this.since) % ASKS.every)
  }

  tick(now: number) {
    if (this.state === 'waiting' && now - this.since >= ASKS.every * ASKS.times) this.activate()
    if (this.secure && now >= this.secure.until) {
      this.secure = null
      this.changed()
    }
  }

  freeze() {
    if (this.state !== 'live' && this.state !== 'frozen') return
    this.state = this.state === 'frozen' ? 'live' : 'frozen'
    this.secure = null
    this.changed()
  }

  /** Back to the beginning, with the same paint. */
  reset() {
    this.state = 'blank'
    this.kind = 'online'
    this.balance = 0
    this.filled = false
    this.events = []
    this.secure = null
    this.changed()
  }

  wear(address: string) {
    this.paint = address
    this.changed()
  }

  // ----------------------------------------------------------------- the money

  /** The smallest top-up it takes now. */
  get least(): number {
    return this.filled ? TOPUP[this.kind].next : TOPUP[this.kind].first
  }

  topUp(amount: number, from: 'test' | 'fees', now = Date.now()): boolean {
    if (this.state === 'blank') return false
    if (this.state === 'frozen' || amount < this.least) {
      this.log(now, 'topup.failed', this.state === 'frozen' ? 'The virtual card is frozen, so nothing was moved' : `A top-up starts at ${usd(this.least)}`, 0, true)
      this.changed()
      return false
    }
    this.balance = cents(this.balance + amount)
    this.filled = true
    this.log(now, 'topup.completed', from === 'fees' ? `${exact(amount)} of fees came in` : `${exact(amount)} of test money came in`, amount)
    this.changed()
    return true
  }

  canPay(amount: number): boolean {
    return this.state === 'live' && this.balance >= amount
  }

  /** What a coffee costs in all. */
  static readonly coffee = cents(COFFEE + BANK.purchase)
  /** A book from another country, in another currency, behind a code. */
  static readonly bookFees = cents(BANK.foreign + BOOK * BANK.border + BANK.secure)

  coffee(now = Date.now()): boolean {
    if (!this.canPay(Sandbox.coffee)) return false
    return this.pay('Coffee', COFFEE, BANK.purchase, now)
  }

  /** More than there is on it, so the shop hears no. */
  overreach(now = Date.now()) {
    if (this.state !== 'live') return
    const fee = Math.min(this.balance, BANK.declined)
    this.balance = cents(this.balance - fee)
    this.log(now, 'card.transaction', `Declined: shoes for ${usd(SHOES)}. There is not that much on it. A ${exact(fee)} fee`, -fee, true)
    this.changed()
  }

  /** A shop abroad asks for a code before it takes the money. */
  askForCode(now = Date.now()) {
    if (!this.canPay(cents(BOOK + Sandbox.bookFees))) return
    const rng = rngFrom(`code/${now}`)
    this.secure = { code: `${rng.int(100, 999)} ${rng.int(100, 999)}`, until: now + CODE_LIFE }
    this.log(now, 'card.otp', 'A bookshop abroad asks for a code')
    this.changed()
  }

  useCode(now = Date.now()) {
    if (!this.secure || now >= this.secure.until) return
    this.secure = null
    this.pay('Book from abroad', BOOK, Sandbox.bookFees, now)
  }

  dropCode() {
    this.secure = null
    this.changed()
  }

  private pay(what: string, amount: number, fee: number, now: number): boolean {
    this.balance = cents(this.balance - amount - fee)
    this.log(now, 'card.transaction', `${what}, ${exact(amount)} and ${exact(fee)} in fees`, -(amount + fee))
    this.changed()
    return true
  }

  // --------------------------------------------------------------- what is said

  private log(at: number, name: EventName, text: string, moved = 0, refused = false) {
    const event: CardEvent = { id: this.nextId++, at, name, text, moved, refused: refused || undefined }
    this.events = [event, ...this.events].slice(0, 20)
    void checked(JSON.stringify({ type: name, created: at, text })).then((ok) => {
      if (!ok) return
      this.events = this.events.map((e) => (e.id === event.id ? { ...e, checked: true } : e))
      this.changed()
    })
  }

  private recall() {
    const kept = readKept<Kept>('card')
    if (!kept || kept.v !== 1 || !Array.isArray(kept.events)) return
    const { kind, state, since, balance, filled, paint, events } = kept
    Object.assign(this, { kind, state, since, balance, filled, paint, events })
    this.nextId = Math.max(0, ...events.map((e) => e.id)) + 1
  }

  /** Follow what another tab does to the same card. */
  watch(): () => void {
    return onKept('card', () => {
      this.recall()
      this.version++
      for (const fn of this.listeners) fn()
    })
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  snapshot = () => this.version

  private changed() {
    this.version++
    if (this.remembers) {
      const { kind, state, since, balance, filled, paint, events } = this
      keep('card', { v: 1, kind, state, since, balance, filled, paint, events } satisfies Kept)
    }
    for (const fn of this.listeners) fn()
  }
}

export const sandbox = new Sandbox(true)

export function useSandbox(): Sandbox {
  useSyncExternalStore(sandbox.subscribe, sandbox.snapshot, sandbox.snapshot)
  return sandbox
}
