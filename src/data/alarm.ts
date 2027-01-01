/**
 * The alarm. A horn on a ship you are on has to reach you wherever you are: on
 * every page of the site, in the title of the tab and, if you allow it, as a
 * notification of the browser. It makes no sound.
 */
import { useSyncExternalStore } from 'react'
import type { Harbour } from './harbour'
import { keep, readKept } from './keep'
import { minutes } from './words'
import { factsOf, type Facts, type Position, type Voyage } from './voyage'

export interface Alarm {
  voyage: Voyage
  position: Position
  facts: Facts
}

/** Ships that are telling you to go. The one with the least time left comes first. */
export function alarmsOf(harbour: Harbour): Alarm[] {
  return harbour.aboard
    .filter(({ voyage }) => voyage.hornAt !== null)
    .map(({ voyage, position }) => ({ voyage, position, facts: factsOf(voyage, harbour.now) }))
    .sort((a, b) => Number(b.facts.left > 0) - Number(a.facts.left > 0) || a.facts.left - b.facts.left)
}

export type Ring = 'off' | 'on' | 'blocked'

const listeners = new Set<() => void>()
let refused = false

function ringNow(): Ring {
  try {
    if (typeof Notification === 'undefined' || refused || Notification.permission === 'denied') return 'blocked'
    return Notification.permission === 'granted' && readKept<boolean>('ring') ? 'on' : 'off'
  } catch {
    return 'blocked'
  }
}

export async function askToRing() {
  try {
    const answer = await Notification.requestPermission()
    keep('ring', answer === 'granted')
    // Sandboxed pages are told "default" without the visitor ever seeing a question.
    refused = answer !== 'granted'
  } catch {
    refused = true
  }
  for (const fn of listeners) fn()
}

export function stopRinging() {
  keep('ring', null)
  for (const fn of listeners) fn()
}

export function useRing(): Ring {
  return useSyncExternalStore((fn) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }, ringNow)
}

/** Say it outside the page. Once per horn. */
export function ring({ voyage }: Alarm) {
  if (ringNow() !== 'on') return
  try {
    const note = new Notification(`The ${voyage.symbol} horn has sounded`, {
      body: `You have ${minutes(voyage.headstart)} to sell before the captain can.`,
      tag: voyage.address,
      requireInteraction: true,
    })
    note.onclick = () => {
      window.focus()
      window.location.hash = `v/${voyage.address}`
      note.close()
    }
  } catch {
    // Some phones only let a service worker do this. The band and the title still tell it.
  }
}
