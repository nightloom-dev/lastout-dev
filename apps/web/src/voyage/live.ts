'use client';

import { streamEventSchema, type StreamEvent, type VoyageView } from '@lastout/core';
import { useEffect, useState } from 'react';

/** The time of the chain, ticking every second. `skew` is how far the chain is from the clock of the browser. */
export function startClock(skew: number, tick: (chainNow: number) => void): () => void {
  const run = () => tick(Date.now() + skew);
  run();
  const timer = setInterval(run, 1000);
  return () => clearInterval(timer);
}

export function useChainNow(skew: number): number {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => startClock(skew, setNow), [skew]);
  return now;
}

/** How long to wait before opening a stream the browser has given up on. */
const REOPEN_MS = 2_000;

/**
 * Whether an event changes a balance on the screen. The trades of other passengers do not, and a read for each of them
 * would use up the calls our RPC route allows one address, leaving none for the exit.
 */
function movesTokens(event: StreamEvent, holders: (string | undefined)[]): boolean {
  if (event.type === 'trade') return holders.includes(event.wallet);
  return event.type === 'stake_added' || event.type === 'captain_exited';
}

/** Follows a stream of events until told to stop. `opened` is called on every connection, the first one and each after a failure. */
export function followEvents(path: string, on: { opened: () => void; event: (event: StreamEvent) => void }): () => void {
  let source: EventSource;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    source = new EventSource(path);
    source.onopen = on.opened;
    source.onmessage = (message) => {
      let json: unknown;
      try {
        json = JSON.parse(message.data);
      } catch {
        return;
      }
      const event = streamEventSchema.safeParse(json).data;
      if (event) on.event(event);
    };
    // The browser reconnects by itself after a break, but not after an answer that is not a stream, as during a deploy.
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) timer = setTimeout(open, REOPEN_MS);
    };
  };
  open();
  return () => {
    clearTimeout(timer);
    source.close();
  };
}

/**
 * Follows the events of one voyage. Every connection reads the voyage and the balances again: events sent while the tab
 * was away are not repeated, except the horn. `holders` names the wallets whose balances are shown, as of the moment of
 * the event.
 */
export function watchVoyage(
  pda: string,
  on: { reread: () => void; balances: () => void; holders: () => (string | undefined)[]; horn: (at: string) => void },
): () => void {
  return followEvents(`/api/stream?pda=${encodeURIComponent(pda)}`, {
    opened: () => {
      on.reread();
      on.balances();
    },
    event: (event) => {
      if (!('pda' in event) || event.pda !== pda) return;
      if (event.type === 'horn') on.horn(event.at);
      on.reread();
      if (movesTokens(event, on.holders())) on.balances();
    },
  });
}

/**
 * The horn as the screen knows it: an event arrives before the fresh row, and the chain time the browser counts may
 * still be a moment behind the block of the horn.
 */
export function afterHorn(voyage: VoyageView, now: number, heardAt: string | undefined): { voyage: VoyageView; now: number } {
  if (!heardAt) return { voyage, now };
  return { voyage: { ...voyage, hornAt: voyage.hornAt ?? heardAt }, now: Math.max(now, Date.parse(heardAt)) };
}
