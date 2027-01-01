'use client';

import { STAKE } from '@lastout/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BARE } from '../shared/dazzle/stage/pace';
import { Slipway, type Slip } from '../shared/dazzle/stage/slipway';
import { useFonts, useStill } from '../shared/dazzle/ui/hooks';
import { float, pointing } from './picture';

/** How long the stripes take to stand and the paint to reach the bow, ms. */
const LAUNCH_MS = 1700;
/** The sun of the style sheet in ship units: its radius, and how far behind the camera's middle it stands. */
const SUN = { radius: 158, behind: 189 };

/** How far the paint has run: not at all without a token, and the further, the more of the captain's money is in it. */
export function paintFor(chosen: boolean, usdc: bigint | null): number {
  if (!chosen) return BARE;
  const [least, most] = [Number(STAKE.min), Number(STAKE.max)];
  const stake = Math.min(most, Math.max(least, Number(usdc ?? 0n)));
  return 690 + 410 * Math.sqrt(Math.log(stake / least) / Math.log(most / least));
}

/** Where the ship lies. The style sheet places the water and the sun, and the ship goes by them. All in css px. */
export function slipOf(hero: DOMRect, sky: DOMRect, sun: DOMRect): Slip {
  const k = sun.width / 2 / SUN.radius;
  return {
    width: Math.round(hero.width), height: Math.round(hero.height), water: sky.bottom - hero.top, k,
    cx: sun.left + sun.width / 2 - hero.left + SUN.behind * k,
  };
}

/**
 * Stops the ship and waits until it has been seen to stop: false if the captain has left the page, which takes the ship
 * with it. A ship that can't be drawn has nothing to show, so there is nothing to wait for.
 */
export async function seenToStop(
  stage: { readonly current: Pick<Slipway, 'canDraw' | 'launch'> | null }, still: boolean, look: () => void,
): Promise<boolean> {
  const ship = stage.current;
  if (!ship) return false;
  if (!ship.canDraw) return true;
  look();
  void ship.launch();
  // A timer and not the end of the moves: a hidden tab draws no frames, and the way to the voyage must not wait for them.
  if (!still) await new Promise((resolve) => setTimeout(resolve, LAUNCH_MS));
  return stage.current !== null;
}

/**
 * The ship of the launch page on its slip. Its stripes run while the captain chooses, faster while the money is on its
 * way, and they stop only when `launched` is called: that is for the lock the chain has confirmed, not for the press.
 */
export function useSlipway(address: string, paint: number, busy: boolean) {
  const still = useStill();
  const fonts = useFonts();
  const hero = useRef<HTMLElement>(null);
  const sun = useRef<HTMLElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const stage = useRef<Slipway>(null);
  /** Undefined until the browser has been asked. */
  const [sails, setSails] = useState<boolean>();

  useLayoutEffect(() => {
    const [el, disc] = [hero.current, sun.current];
    if (!el || !disc || !dock.current) return;
    const { ship, sink } = float(dock.current, (canvas) => new Slipway(canvas, still));
    stage.current = ship;
    setSails(ship.canDraw);
    const arrange = () => ship.layout(slipOf(el.getBoundingClientRect(), disc.parentElement!.getBoundingClientRect(), disc.getBoundingClientRect()));
    arrange();
    const watch = new ResizeObserver(arrange);
    watch.observe(el);
    watch.observe(disc);
    ship.start();
    return () => {
      watch.disconnect();
      sink();
      stage.current = null;
    };
  }, [still]);
  useLayoutEffect(() => stage.current?.show(address, paint), [address, paint, still]);
  useEffect(() => stage.current?.hurry(busy), [busy, still]);
  useEffect(() => stage.current?.letter(), [fonts, still]);

  /** The lock is confirmed. Resolves when the ship has been seen to stop: false if the captain has left the page meanwhile. */
  const launched = () => seenToStop(stage, still, () => hero.current?.scrollIntoView({ block: 'nearest' }));
  return { hero, sun, dock, sails, launched, point: pointing(hero, stage) };
}
