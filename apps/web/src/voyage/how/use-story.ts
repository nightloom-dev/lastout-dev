import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { paintScene } from '../../shared/dazzle/engine/still';
import { PULL, RUN } from '../../shared/dazzle/stage/pace';
import { easeIn, easeInOut, easeOut, linear, slam, Tweener } from '../../shared/dazzle/stage/tween';
import { pixelRatio, useStill } from '../../shared/dazzle/ui/hooks';
import { dialAt, LENGTH, LOOSE, toldAt, TUGS, type Told } from './story';

/** Where the dial rests when it does not turn itself: a crew is aboard and nothing has happened yet. */
const AT_SEA = 0.5;
/** ms: the lock shuts, night falls, windows follow a jump of the dial. */
const TAKES = { lock: 1900, unlock: 900, night: 1300, windows: 600 } as const;
const WAYS = [easeOut, easeInOut, easeIn] as const;

/** It tells itself once. Whoever comes back finds the ship at sea. */
let told = false;

/** Night comes over the words as well, so they have to know how far it is. */
type Shade = 'day' | 'turning' | 'night';

/** What the picture is doing. Lives outside React's render cycle. */
class Picture {
  /** `pull`: how far the captain has pulled the ship out of its lock. */
  private readonly values = { lock: 0, night: 0, fill: 0, pull: 0 };
  private readonly tween = new Tweener(this.values);
  private told: Told | null = null;
  private phase = 0.3;
  private last = 0;
  private dirty = true;
  /** Counts the pulls, so the one that was cut short does not go on. */
  private pulls = 0;

  /** What is true now. Small steps are followed at once, and a jump takes its time. */
  show(next: Told, still: boolean) {
    const { tween, told: was } = this;
    this.told = next;
    this.dirty = true;
    if (!was || still) return tween.set({ lock: next.locked ? 1 : 0, night: next.dark ? 1 : 0, fill: next.fill, pull: 0 });
    this.wake();
    if (next.locked !== was.locked) void tween.to({ lock: next.locked ? 1 : 0 }, next.locked ? TAKES.lock : TAKES.unlock, easeInOut);
    if (next.dark !== was.dark) void tween.to({ night: next.dark ? 1 : 0 }, TAKES.night, linear);
    if (Math.abs(next.fill - was.fill) > 0.03) void tween.to({ fill: next.fill }, TAKES.windows, easeInOut);
    else if (next.fill !== was.fill) tween.set({ fill: next.fill });
  }

  /** The captain pulls, slips back, pulls harder, and the hull shuts on them. */
  async pullOut(shut: () => void) {
    const pull = ++this.pulls;
    this.wake();
    for (const [i, [far, share]] of TUGS.entries()) {
      await this.tween.to({ pull: far }, PULL * share, WAYS[i]);
      if (pull !== this.pulls) return;
    }
    void this.tween.to({ pull: 0 }, 130, slam);
    shut();
  }

  /** The captain is let go of in the middle of a pull. */
  letGo() {
    this.pulls++;
    this.tween.set({ pull: 0 });
    this.dirty = true;
  }

  spoil() {
    this.dirty = true;
  }

  /** The loop rests while the picture is out of sight. Nothing that starts now has started back then. */
  private wake() {
    this.tween.tick(performance.now());
  }

  /** `top`: where the words end and the ship may begin, css px. */
  paint(canvas: HTMLCanvasElement, address: string, top: number, seconds: number, still: boolean) {
    const { values: v, tween, told: t } = this;
    if (!t) return;
    const dt = this.last ? Math.min(0.05, seconds - this.last) : 0;
    this.last = seconds;
    const busy = tween.busy;
    tween.tick(seconds * 1000);
    const runs = v.lock === 0 && !still;
    if (runs) this.phase = (this.phase + RUN.open * dt) % 1;
    if (!busy && !runs && !this.dirty) return;
    this.dirty = false;
    const pull = Math.max(0, v.pull);
    paintScene(canvas, {
      address,
      width: canvas.clientWidth,
      height: canvas.clientHeight,
      dpr: pixelRatio(2),
      top,
      lock: v.lock * (1 - LOOSE * pull),
      phase: pull > 0 ? pull : this.phase,
      fill: v.fill,
      night: v.night,
      tear: 9 * pull,
      you: t.you,
      forsaken: t.forsaken,
    });
  }

  get shade(): Shade {
    const { night } = this.values;
    return night <= 0 ? 'day' : night < 1 ? 'turning' : 'night';
  }
}

export type Story = ReturnType<typeof useStory>;

/** The one dial of the page, and whoever turns it. */
export function useStory() {
  const still = useStill();
  const [dial, setDial] = useState(() => (still || told ? AT_SEA : 0));
  const [playing, setPlaying] = useState(() => !still && !told);
  const [shade, cast] = useState<Shade>('day');
  const [picture] = useState(() => new Picture());
  const clock = useRef(0);
  /** React hears of a stop one frame later than the loop, and the loop must not turn the dial back by then. */
  const turning = useRef(playing);
  const now = useMemo(() => toldAt(dial), [dial]);

  useLayoutEffect(() => picture.show(now, still), [picture, now, still]);
  useEffect(() => {
    told = true;
  }, []);

  const stop = useCallback(() => {
    turning.current = false;
    setPlaying(false);
  }, []);
  // The server cannot know that less motion is wanted, so the first render may have set the dial going.
  useLayoutEffect(() => {
    if (!still || !turning.current) return;
    stop();
    setDial(AT_SEA);
  }, [still, stop]);

  /** Somebody took the handle, or picked a part. */
  const turnTo = useCallback((to: number) => {
    stop();
    picture.letGo();
    setDial(to);
  }, [picture, stop]);
  const play = useCallback(() => {
    picture.letGo();
    clock.current = 0;
    turning.current = true;
    setDial(0);
    setPlaying(true);
  }, [picture]);
  /** So much time has passed while the picture was on screen. */
  const pass = useCallback((seconds: number) => {
    if (!turning.current) return;
    clock.current += seconds;
    setDial(Math.round(dialAt(clock.current) * 500) / 500);
    if (clock.current >= LENGTH) stop();
  }, [stop]);

  /** Wherever the dial was: a crew is aboard, it is day, and the captain wants out. `shut` is called once the hull has shut. */
  const refuse = useCallback((shut: () => void) => {
    stop();
    setDial(AT_SEA);
    picture.show(toldAt(AT_SEA), true);
    if (still) shut();
    else void picture.pullOut(shut);
  }, [picture, still, stop]);

  return { dial, now, shade, playing, picture, still, turnTo, play, stop, pass, cast, refuse };
}
