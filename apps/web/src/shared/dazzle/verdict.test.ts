import { describe, expect, it } from 'vitest'
import { EXIT_LIMIT, EXIT_TIGHT } from './money'
import { EXIT_PARTS, exitAt, GAIN_PARTS, gainAt, gateOf, LAST_CALL, mayBoard, STANDS, standOf, verdictOf, whereOf, type Exit, type Gate, type Kind, type Stand } from './verdict'

const HOUR = 3_600_000

const exit = { phase: 'active', slippage: 0, toHorn: HOUR, boardingOpen: true } satisfies Exit
const gate = (changed: Partial<Exit>) => gateOf({ ...exit, ...changed })

describe('the gate', () => {
  it('is about the way out, and closes only above the limit', () => {
    expect(gate({})).toBe('open')
    expect(gate({ slippage: EXIT_TIGHT })).toBe('open')
    expect(gate({ slippage: EXIT_TIGHT + 0.01 })).toBe('tight')
    expect(gate({ slippage: EXIT_LIMIT })).toBe('tight')
    expect(gate({ slippage: EXIT_LIMIT + 0.01 })).toBe('full')
    expect(gate({ boardingOpen: false })).toBe('full')
  })

  it('shuts before the auto-horn, at the horn and after the voyage', () => {
    expect(gate({ toHorn: LAST_CALL })).toBe('soon')
    expect(gate({ slippage: EXIT_LIMIT + 1, toHorn: LAST_CALL })).toBe('full')
    expect(gate({ phase: 'horn' })).toBe('horn')
    expect(gate({ phase: 'unlocked' })).toBe('horn')
    expect(gate({ phase: 'closed' })).toBe('ended')
  })

  it('answers unknown, not yes, when a fact is missing', () => {
    for (const missing of [{ phase: null }, { slippage: null }, { slippage: NaN }, { toHorn: null }, { toHorn: NaN }, { boardingOpen: null }]) {
      expect(gate(missing)).toBe('unknown')
    }
  })

  it('still refuses on what it does know', () => {
    expect(gate({ slippage: null, boardingOpen: false })).toBe('full')
    expect(gate({ slippage: null, toHorn: LAST_CALL })).toBe('soon')
    expect(gate({ slippage: null, phase: 'horn' })).toBe('horn')
  })

  it('lets people aboard only when it is open or tight', () => {
    const all: Gate[] = ['open', 'tight', 'full', 'soon', 'horn', 'ended', 'unknown']
    expect(all.filter(mayBoard)).toEqual(['open', 'tight'])
  })
})

describe('the stand', () => {
  it('is about the captain’s price, and stocks are judged more strictly than tokens', () => {
    const row = (kind: Kind, ...gains: number[]) => gains.map((g) => standOf(g, kind))
    expect(row('token', -0.2, 0, 0.001, 0.05, 0.051, 0.15, 0.151)).toEqual(['below', 'below', 'near', 'near', 'late', 'late', 'far'])
    expect(row('stock', -0.2, 0, 0.001, 0.015, 0.016, 0.04, 0.041)).toEqual(['below', 'below', 'near', 'near', 'late', 'late', 'far'])
  })
})

describe('the verdict', () => {
  const gates: Gate[] = ['open', 'tight', 'full', 'soon', 'horn', 'ended', 'unknown']
  const stands: Stand[] = ['below', 'near', 'late', 'far', 'unknown']
  const gains: Record<Stand, number> = { below: -0.018, near: 0.03, late: 0.124, far: 0.31, unknown: NaN }
  const facts = (gate: Gate, stand: Stand) => ({ gate, stand, gain: gains[stand], slippage: 2.4, headstart: 120, toHorn: 95_000 })

  it('has words for every ship', () => {
    for (const gate of gates) {
      for (const stand of stands) {
        const { title, why } = verdictOf(facts(gate, stand))
        for (const text of [title, why]) expect(text).not.toMatch(/undefined|NaN|null/)
        expect(title).toMatch(/^[A-Z0-9]/)
        expect(title).not.toMatch(/\.$/)
        expect(why).toMatch(/\.$/)
      }
    }
  })

  it('warns of a tight way out next to whatever it says about the price', () => {
    for (const stand of stands) {
      expect(verdictOf(facts('tight', stand)).why).toContain('2.4%')
      expect(verdictOf(facts('open', stand)).why).not.toContain('2.4%')
    }
  })

  it('says how long the crew has when the horn is close', () => {
    expect(verdictOf(facts('soon', 'near')).why).toContain('1:35')
  })

  it('does not compare a price it does not have', () => {
    expect(standOf(null, 'token')).toBe('unknown')
    expect(verdictOf({ ...facts('open', 'unknown'), gain: null }).title).toBe('Price not compared')
  })

  it('names a cost of a full ship only when there is a measured one above the limit', () => {
    const why = (slippage: number | null) => verdictOf({ ...facts('full', 'near'), slippage }).why
    expect(why(7)).toContain('7.0%')
    expect(why(100)).toContain('would not take everyone')
    for (const slippage of [null, 2.4]) expect(why(slippage)).not.toContain('%')
  })

  it('never calls a tenth of nothing above or below', () => {
    expect(whereOf(0.0004)).toBe('same price as the captain')
    expect(whereOf(-0.0004)).toBe('same price as the captain')
    expect(whereOf(0.124)).toBe('12.4% above the captain')
    expect(whereOf(-0.018, 'you')).toBe('1.8% below you')
    expect(verdictOf({ ...facts('open', 'near'), gain: 0 }).title).toBe('Same price as the captain')
  })
})

describe('the two dials', () => {
  it('end where their parts end', () => {
    expect(GAIN_PARTS.reduce((sum, p) => sum + p.share, 0)).toBe(100)
    expect(EXIT_PARTS.reduce((sum, p) => sum + p.share, 0)).toBe(EXIT_LIMIT)
  })

  it('put a price into the part that is named after it, and never turn back', () => {
    const names: Record<Exclude<Stand, 'unknown'>, string> = { below: 'below', near: 'near', late: 'late', far: 'very late' }
    for (const kind of Object.keys(STANDS) as Kind[]) {
      let before = 0
      for (let gain = -0.29993; gain < 0.8; gain += 0.0007) {
        const at = gainAt(gain, kind)
        expect(at).toBeGreaterThanOrEqual(before)
        expect(at).toBeLessThan(1)
        before = at
        let edge = 0
        const part = GAIN_PARTS.find((p) => at * 100 <= (edge += p.share) + 1e-9)!
        expect(part.name).toBe(names[standOf(gain, kind) as keyof typeof names])
      }
    }
  })

  it('stop at the limit of the exit', () => {
    expect(exitAt(0)).toBe(0)
    expect(exitAt(EXIT_LIMIT)).toBe(1)
    expect(exitAt(EXIT_LIMIT * 3)).toBe(1)
  })
})
