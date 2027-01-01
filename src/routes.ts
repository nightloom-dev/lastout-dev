/**
 * Every address of the site. They live after the # so that the build works from
 * any folder and a link opens without a server that knows about it.
 *
 *   #                  front page while the vote is on, the terminal afterwards
 *   #about             front page, always
 *   #terminal          the ship to look at first, with all the others below
 *   #ships             the same page, from the list down
 *   #v/<address>       one voyage
 *   #launch[/<token>]  lock your own money and take a crew
 *   #me                what you have aboard, your ships, your fees
 *   #captains          everybody who has sailed
 *   #c/<who>           one captain
 *   #card              the virtual card
 *   #system[/<part>]   how the lock works and what it can't do
 *   #design            the design system this is painted with
 */
import { CLOSES } from './data/vote'

export type Place =
  | { page: 'landing' }
  | { page: 'voyage'; ship: string | null; at?: 'ships' }
  | { page: 'launch'; symbol: string | null }
  | { page: 'me' }
  | { page: 'captains' }
  | { page: 'captain'; who: string }
  | { page: 'card' }
  | { page: 'system'; part: string | null }
  | { page: 'design' }

export type Page = Place['page']

export function placeFrom(hash: string, now = Date.now()): Place {
  const [name, ...rest] = hash.replace(/^#\/?/, '').split('/')
  let tail = rest.join('/')
  try {
    tail = decodeURIComponent(tail)
  } catch {
    // A broken link still opens something.
  }
  switch (name) {
    case '':
      return now > CLOSES ? { page: 'voyage', ship: null } : { page: 'landing' }
    case 'about':
      return { page: 'landing' }
    case 'terminal':
      return { page: 'voyage', ship: null }
    case 'ships':
      return { page: 'voyage', ship: null, at: 'ships' }
    case 'v':
      return { page: 'voyage', ship: tail || null }
    case 'launch':
    case 'captain':
      return { page: 'launch', symbol: tail ? tail.toUpperCase() : null }
    case 'me':
      return { page: 'me' }
    case 'captains':
      return { page: 'captains' }
    case 'c':
      return tail ? { page: 'captain', who: tail } : { page: 'captains' }
    case 'card':
    case 'cards':
      return { page: 'card' }
    case 'system':
    case 'how':
      return { page: 'system', part: tail || null }
    case 'design':
      return { page: 'design' }
    default:
      return { page: 'landing' }
  }
}

export const toShip = (address: string) => `#v/${address}`
export const toLaunch = (symbol?: string) => (symbol ? `#launch/${symbol}` : '#launch')
export const toCaptain = (who: string) => `#c/${encodeURIComponent(who.replace(/^@/, ''))}`

/** A profile is opened by name or by address. Names are kept with their @. */
export const captainFrom = (who: string) => (who.length > 30 || who.startsWith('@') ? who : `@${who}`)

/** The link to hand to somebody else. */
export function fullLink(hash: string): string {
  const { origin, pathname } = window.location
  return `${origin === 'null' ? '' : origin}${pathname}${hash}`
}

export function titleOf(place: Place): string {
  switch (place.page) {
    case 'landing':
      return 'LastOut. The captain leaves last.'
    case 'voyage':
      return 'Ships at sea'
    case 'launch':
      return 'Launch a ship'
    case 'me':
      return 'Your ships'
    case 'captains':
      return 'Captains'
    case 'captain':
      return `Captain ${captainFrom(place.who)}`
    case 'card':
      return 'Virtual card'
    case 'system':
      return 'How the lock works'
    case 'design':
      return 'Dazzle, the design system'
  }
}
