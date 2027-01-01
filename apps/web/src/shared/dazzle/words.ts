/**
 * Numbers and times in words. One way to write each of them, on every screen.
 * These take plain numbers of dollars; exact micro-USDC amounts are written by `../format`.
 */
import { shorten } from '../format'

export function usd(value: number): string {
  const whole = Math.abs(value % 1) < 0.005
  const text = Math.abs(value).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })
  return value < 0 && text !== '$0' ? `−${text}` : text
}

/** What is on an account: always with its cents. */
export function exact(value: number): string {
  return `$${Math.max(0, value).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`
}

/** A result: always with its sign and its cents. */
export function gain(value: number): string {
  const amount = Math.abs(value).toFixed(2)
  const sign = amount === '0.00' ? '' : value > 0 ? '+' : '−'
  return `${sign}$${amount.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`
}

/** Prices keep four significant digits, however small the token. */
export function price(value: number): string {
  if (value >= 100) return `$${value.toFixed(2)}`
  if (value >= 1) return `$${value.toFixed(3)}`
  const places = Math.min(12, Math.max(4, Math.ceil(-Math.log10(value)) + 3))
  return `$${value.toFixed(places)}`
}

export function percent(value: number, digits = 1): string {
  const amount = Math.abs(value * 100).toFixed(digits)
  const sign = Number(amount) === 0 ? '' : value > 0 ? '+' : '−'
  return `${sign}${amount}%`
}

/** How many coins: no decimals where there are thousands of them, enough where there is less than one. */
export function coins(value: number): string {
  const digits = value >= 1000 ? 0 : value >= 10 ? 1 : value >= 0.1 ? 3 : 5
  return value.toLocaleString('en-US', { maximumFractionDigits: digits })
}

/** $3.8T, $1.8B, $21M, $640K. */
export function large(value: number): string {
  const [unit, size] = value >= 1e12 ? ['T', 1e12] : value >= 1e9 ? ['B', 1e9] : value >= 1e6 ? ['M', 1e6] : ['K', 1e3]
  const n = value / (size as number)
  return `$${n >= 10 ? n.toFixed(0) : n.toFixed(1)}${unit}`
}

/** An address is cut to its ends; a name short enough to read stays whole. */
export function short(address: string): string {
  return address.length <= 12 ? address : shorten(address)
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** 14:05 */
export function hour(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/** 29 Dec */
export function day(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Clock time within the same day or the next half day, day and time further away. */
export function moment(ms: number, now: number): string {
  const same = new Date(ms).toDateString() === new Date(now).toDateString()
  if (same || Math.abs(ms - now) < 12 * HOUR) return hour(ms)
  if (Math.abs(ms - now) < 6 * DAY) return `${new Date(ms).toLocaleDateString('en-GB', { weekday: 'short' })} ${hour(ms)}`
  return `${day(ms)}, ${hour(ms)}`
}

/** 49 min, 2 h 14 min, 3 d 9 h. */
export function stretchOf(ms: number): string {
  const m = Math.max(0, Math.round(ms / MINUTE))
  if (m < 1) return 'under 1 min'
  if (m < 60) return `${m} min`
  if (m < 1440) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`
  const h = Math.floor((m % 1440) / 60)
  return h ? `${Math.floor(m / 1440)} d ${h} h` : `${Math.floor(m / 1440)} d`
}

/** The same where there is no room: 49 min, 2 h, 3 d. */
export function brief(ms: number): string {
  const m = Math.max(0, Math.round(ms / MINUTE))
  return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`
}

/** A headstart in running text. */
export function minutes(seconds: number): string {
  if (seconds < 120) return seconds === 60 ? '1 minute' : `${seconds} seconds`
  return seconds % 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds / 60} minutes`
}

/** What a countdown says: 1:42. It reaches 0:00 only when the time is up. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function ago(ms: number): string {
  if (ms < MINUTE) return 'just now'
  if (ms < 2 * MINUTE) return 'a minute ago'
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} minutes ago`
  if (ms < 2 * HOUR) return 'an hour ago'
  if (ms < DAY) return `${Math.floor(ms / HOUR)} hours ago`
  return ms < 2 * DAY ? 'a day ago' : `${Math.floor(ms / DAY)} days ago`
}

/** The same words at the beginning of a sentence. */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
}

/**
 * The width of letters that say how long something takes, percent. Two minutes
 * are as narrow as the typeface goes, a week is as wide.
 */
export function widthOf(ms: number): number {
  const [short_, long] = [2 * MINUTE, 7 * DAY]
  const k = Math.log(Math.max(ms, 1) / short_) / Math.log(long / short_)
  return 50 + 100 * Math.min(1, Math.max(0, k))
}
