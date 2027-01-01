/**
 * What the pier is busy with apart from its page: choosing a wallet. It happens in
 * the pier itself, so nothing ever covers the ship you are deciding about.
 */
import { useSyncExternalStore } from 'react'

let asking: string | null = null
const listeners = new Set<() => void>()

function set(value: string | null) {
  asking = value
  for (const fn of listeners) fn()
}

/** Ask for a wallet, and say what it is needed for. */
export const askWallet = (what = '') => set(what)
export const stopAsking = () => set(null)

/** What a wallet is wanted for. Null when nobody asks. */
export function useAsking(): string | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    () => asking,
    () => null,
  )
}
