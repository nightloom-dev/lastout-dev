import { describe, expect, it } from 'vitest'
import { CLOSES } from '../src/data/vote'
import { captainFrom, placeFrom, titleOf, toCaptain, toLaunch, toShip } from '../src/routes'

const VOTING = CLOSES - 1
const open = (hash: string, now = VOTING) => placeFrom(hash, now)

describe('the front door', () => {
  it('is the landing while the vote is on, and the terminal afterwards', () => {
    expect(open('')).toEqual({ page: 'landing' })
    expect(open('#')).toEqual({ page: 'landing' })
    expect(open('#', CLOSES + 1)).toEqual({ page: 'voyage', ship: null })
    expect(open('#about', CLOSES + 1)).toEqual({ page: 'landing' })
  })
})

describe('an address', () => {
  it('opens its page', () => {
    expect(open('#terminal')).toEqual({ page: 'voyage', ship: null })
    expect(open('#ships')).toEqual({ page: 'voyage', ship: null, at: 'ships' })
    expect(open('#me')).toEqual({ page: 'me' })
    expect(open('#captains')).toEqual({ page: 'captains' })
    expect(open('#design')).toEqual({ page: 'design' })
    expect(open('#system/limits')).toEqual({ page: 'system', part: 'limits' })
  })

  it('may be written with a slash, and by its other name', () => {
    expect(open('#/terminal')).toEqual(open('#terminal'))
    expect(open('#cards')).toEqual(open('#card'))
    expect(open('#how')).toEqual(open('#system'))
    expect(open('#captain')).toEqual(open('#launch'))
  })

  it('opens something even when it is broken', () => {
    expect(open('#v/%E0%A4%A')).toMatchObject({ page: 'voyage' })
    expect(open('#v/')).toEqual({ page: 'voyage', ship: null })
    expect(open('#c/')).toEqual({ page: 'captains' })
    expect(open('#nowhere')).toEqual({ page: 'landing' })
  })

  it('leads back to what it was made from', () => {
    expect(open(toShip('UqFY'))).toEqual({ page: 'voyage', ship: 'UqFY' })
    expect(open(toLaunch())).toEqual({ page: 'launch', symbol: null })
    expect(open(toLaunch('bonk'))).toEqual({ page: 'launch', symbol: 'BONK' })
    const address = 'APVdiVL5MjCtfjmrWukhArPM21CYC92KoUD3XMzMRdze'
    for (const who of ['@genesis', address]) {
      const place = open(toCaptain(who))
      expect(place.page === 'captain' && captainFrom(place.who)).toBe(who)
    }
  })

  it('has a title of its own', () => {
    const titles = ['#about', '#terminal', '#launch', '#me', '#captains', '#c/genesis', '#card', '#system', '#design'].map((h) => titleOf(open(h)))
    expect(new Set(titles).size).toBe(titles.length)
    expect(titles[5]).toBe('Captain @genesis')
    expect(titles[6]).toBe('Virtual card')
  })
})
