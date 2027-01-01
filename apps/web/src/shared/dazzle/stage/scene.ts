/**
 * What the stage draws of a voyage. Each screen maps its own data to this; times
 * are in ms.
 */

/** One boarding. It stays in the list after its owner has left. */
export interface SceneSeat {
  /** Who owns it. Together with `at` it says which seat this is from one scene to the next. */
  wallet: string
  /** Windows this seat lights. */
  places: number
  /** When they came aboard. */
  at: number
  out?: { at: number }
}

/** One candle of the market. `t` is when it opens. */
export interface SceneCandle {
  t: number
  o: number
  h: number
  l: number
  c: number
}

export interface Scene {
  address: string
  /** Oldest first, each `frame` ms long. Empty while the market has said nothing: then there is no wake. */
  candles: readonly SceneCandle[]
  frame: number
  /** What the captain paid on average. Null when it is not known. */
  paid: number | null
  /** The visitor's place aboard: when they came first, and what they paid on average. */
  you: { at: number; price: number } | null
  /** When the captain locked. */
  openedAt: number
  /** The horn sounds by itself at this moment. */
  autoHornAt: number
  seats: readonly SceneSeat[]
  hornAt: number | null
  /** Seconds the crew gets after the horn. */
  headstart: number
  /** The captain is gone. `kept`: they took the coins back and nothing was sold. */
  end: { at: number; kept?: boolean } | null
}
