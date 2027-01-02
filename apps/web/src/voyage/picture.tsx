'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { Scene } from '../shared/dazzle/stage/scene';
import { Stage, type Room } from '../shared/dazzle/stage/stage';
import { footOf, HOURS } from '../shared/dazzle/stage/wake';
import { useDesk, useFonts, useSide, useStill } from '../shared/dazzle/ui/hooks';
import { price } from '../shared/dazzle/words';

/** How long the dark window of the captain is seen before the day comes back, ms. */
const LAST_LOOK_MS = 1800;
const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

/** Where the chart lies in the picture. `said` is how far down the words reach. All in css px. */
export function roomOf({ width, height, said, desk, side }: { width: number; height: number; said: number; desk: boolean; side: boolean }): Room {
  const common = { width, height, phone: !side, crew: desk, over: side ? 26 : 0, sky: side ? 22 : said };
  const box = (part: number, foot: number, tall: number, step: number) => {
    const bottom = height - foot;
    return { x0: 0, x1: Math.round(width * part), top: Math.max(bottom - tall, desk ? said + 14 : 0), bottom, step };
  };
  if (desk) return { ...common, box: box(0.53, footOf(true) + HOURS + 4, clamp(height * 0.24, 100, 230), 7) };
  if (side) return { ...common, box: box(0.42, 50, clamp(height * 0.19, 54, 90), 3.5) };
  return { ...common, box: box(0.313, 78, clamp(height * 0.152, 64, 120), 2.5) };
}

/** How high the picture has to be for the words, the ship and the chart not to lie on each other. */
export function heightFor(said: number, desk: boolean, side: boolean): number {
  if (desk) return said + 14 + 100 + footOf(true) + HOURS + 4;
  return side ? said + 54 + 50 + 10 : said + 130 + 64 + 78;
}

/**
 * Put a ship on a canvas of its own. A ship gives its WebGL context back when it goes, and a canvas never gets a second
 * one, so the next ship needs another canvas.
 */
export function float<S extends { dispose(): void }>(dock: HTMLElement, build: (canvas: HTMLCanvasElement) => S): { ship: S; sink: () => void } {
  const canvas = dock.ownerDocument.createElement('canvas');
  dock.append(canvas);
  const ship = build(canvas);
  return {
    ship,
    sink: () => {
      ship.dispose();
      canvas.remove();
    },
  };
}

/** The camera leans with the mouse while it is over the picture. A finger scrolls instead. */
export function pointing(hero: RefObject<HTMLElement | null>, ship: RefObject<{ setPointer(x: number | null, y?: number): void } | null>) {
  return {
    onPointerMove: (e: PointerEvent) => {
      const box = hero.current?.getBoundingClientRect();
      if (!box || e.pointerType === 'touch') return;
      ship.current?.setPointer(((e.clientX - box.left) / box.width) * 2 - 1, ((e.clientY - box.top) / box.height) * 2 - 1);
    },
    onPointerLeave: () => ship.current?.setPointer(null),
  };
}

interface Light { address: string; night: boolean; turning: boolean }

/** The first ship of a visit sails in; the ones after it, and a second look at the same, are simply there. */
let entered = false;

/**
 * The ship, the sea and the chart as one picture. `dark` says it has to be night. The page follows `night`: it turns in
 * the very frame in which the picture is done turning.
 */
export function usePicture(scene: Scene | undefined, dark: boolean, me: string | null, now: () => number) {
  const side = useSide();
  const desk = useDesk();
  const still = useStill();
  const fonts = useFonts();
  const hero = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const boat = useRef<HTMLDivElement>(null);
  const wake = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage>(null);
  const slammed = useRef(() => {});
  const [light, setLight] = useState<Light>();
  /** Undefined until the browser has been asked. */
  const [sails, setSails] = useState<boolean>();
  const address = scene?.address;
  // Opened after the horn, the page is night from the start, in the markup of the server as well.
  if (address && light?.address !== address) setLight({ address, night: dark, turning: false });
  const { night, turning } = light ?? { night: false, turning: false };
  const turn = useCallback((part: Partial<Light>) => setLight((l) => l && { ...l, ...part }), []);
  const latest = useRef({ scene, me, now, night });
  latest.current = { scene, me, now, night };
  const look = useCallback(() => ({ scene: latest.current.scene!, me: latest.current.me, now: () => latest.current.now() }), []);

  const ready = address !== undefined;
  useLayoutEffect(() => {
    const water = wake.current;
    const el = hero.current;
    if (!ready || !boat.current || !water || !el) return;
    const { ship: s, sink } = float(boat.current, (canvas) => new Stage(canvas, water, el, {
      slam: () => slammed.current(),
      dark: (on) => {
        const change = () => turn(on ? { night: true, turning: false } : { night: false, turning: true });
        if (still || !s.canDraw) change();
        else flushSync(change);
      },
    }, still));
    stage.current = s;
    setSails(s.canDraw);
    s.start();
    return () => {
      sink();
      stage.current = null;
      turn({ turning: false });
    };
  }, [ready, still, turn]);

  useEffect(() => stage.current?.letter(), [fonts, still, ready]);

  useLayoutEffect(() => {
    const el = hero.current;
    if (!ready || !el) return;
    const arrange = () => {
      const said = words.current ? words.current.offsetTop + words.current.offsetHeight : 0;
      el.style.setProperty('--need', `${night ? said + 24 : heightFor(said, desk, side)}px`);
      const { clientWidth: width, clientHeight: height } = el;
      if (!width || !height) return;
      el.style.setProperty('--w', `${width}px`);
      el.style.setProperty('--h', `${height}px`);
      stage.current?.layout(roomOf({ width, height, said, desk, side }));
    };
    arrange();
    const watch = new ResizeObserver(arrange);
    watch.observe(el);
    if (words.current) watch.observe(words.current);
    return () => watch.disconnect();
  }, [ready, desk, side, night, still]);

  useLayoutEffect(() => {
    if (!scene || !stage.current) return;
    stage.current.show(look(), latest.current.night, !entered);
    entered = true;
  }, [scene, me, still, look]);

  useEffect(() => {
    const s = stage.current;
    if (!s || turning || dark === night) return;
    if (dark) {
      turn({ turning: true });
      void s.nightfall();
      return;
    }
    const timer = setTimeout(() => void s.dawn(look()).then(() => turn({ turning: false })), still || !s.canDraw ? 0 : LAST_LOOK_MS);
    return () => clearTimeout(timer);
  }, [dark, night, turning, still, address, look, turn]);

  /** The captain pulls to get out and the hull shuts. Without a ship to move it has shut at once. */
  const refuse = useCallback((slam: () => void) => {
    slammed.current = slam;
    if (stage.current) void stage.current.refuse();
    else slam();
  }, []);

  return { hero, words, boat, wake, sails, side, night, turning, refuse, point: pointing(hero, stage) };
}

/** Where the ship is drawn: the stage brings the canvas. It is a picture of something only once the ship can be drawn. */
export function Boat({ dock, sails, label }: { dock: RefObject<HTMLDivElement | null>; sails?: boolean; label: string }) {
  return <div ref={dock} className="boat" role={sails ? 'img' : undefined} aria-label={sails ? label : undefined} aria-hidden={sails ? undefined : true} />;
}

/** The price now and the captain's, at the edge of the pier. The stage moves them. The words above say the same aloud. */
export function Plates({ now, paid, side }: { now?: number; paid: number | null; side: boolean }) {
  return (
    <div className="plates" aria-hidden="true">
      {side && now !== undefined && <p className="plate-price now">{price(now)} <small>now</small></p>}
      {paid !== null && <p className="plate-price paid">{side ? <>{price(paid)} <small>captain paid</small></> : `captain paid ${price(paid)}`}</p>}
      {side && now !== undefined && paid !== null && <i className="gap" />}
    </div>
  );
}
