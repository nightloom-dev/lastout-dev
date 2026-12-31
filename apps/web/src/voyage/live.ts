'use client';

import { streamEventSchema, type VoyageView } from '@lastout/core';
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

/**
 * Follows the events of one voyage. Every connection, the first one and each after a failure, reads the voyage again:
 * events sent while the tab was away are not repeated, except the horn.
 */
export function watchVoyage(pda: string, on: { reread: () => void; horn: (at: string) => void }): () => void {
  const source = new EventSource(`/api/stream?pda=${encodeURIComponent(pda)}`);
  source.onopen = () => on.reread();
  source.onmessage = (message) => {
    let json: unknown;
    try {
      json = JSON.parse(message.data);
    } catch {
      return;
    }
    const event = streamEventSchema.safeParse(json).data;
    if (!event || !('pda' in event) || event.pda !== pda) return;
    if (event.type === 'horn') on.horn(event.at);
    on.reread();
  };
  return () => source.close();
}

/**
 * The horn as the screen knows it: an event arrives before the fresh row, and the chain time the browser counts may
 * still be a moment behind the block of the horn.
 */
export function afterHorn(voyage: VoyageView, now: number, heardAt: string | undefined): { voyage: VoyageView; now: number } {
  if (!heardAt) return { voyage, now };
  return { voyage: { ...voyage, hornAt: voyage.hornAt ?? heardAt }, now: Math.max(now, Date.parse(heardAt)) };
}
