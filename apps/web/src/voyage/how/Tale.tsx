import { useEffect, useId, useRef, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { Headline } from '../../shared/dazzle/ui/Headline';
import { useFonts } from '../../shared/dazzle/ui/hooks';
import { BetrayalWord, type Act } from '../betrayal-panel';
import { describe, PARTS } from './story';
import type { Story } from './use-story';

interface Props {
  story: Story;
  /** Whose paint the ship wears. */
  address: string;
  /** How far the answer to the captain has been played. */
  act: Act;
  /** Somebody turns the dial: whatever covers the picture has to go. */
  onTurn: () => void;
}

/** One voyage from nobody being bound to the last window going out, and the dial that turns it. */
export function Tale({ story, address, act, onTurn }: Props) {
  const { dial, now, shade, playing, picture, still, turnTo, play, stop, pass, cast } = story;
  const view = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fonts = useFonts();
  const id = useId();
  const turn = (to: number) => {
    onTurn();
    turnTo(to);
  };
  const again = () => {
    onTurn();
    play();
  };

  // One loop for everything: the story goes on, the picture follows, and the words learn that it is night.
  useEffect(() => {
    const el = canvas.current;
    const box = view.current;
    const text = words.current;
    if (!el || !box || !text) return;
    let top = 0;
    const read = () => {
      top = text.offsetTop + text.offsetHeight;
      picture.spoil();
    };
    read();
    const sizes = new ResizeObserver(read);
    sizes.observe(box);
    sizes.observe(text);

    let raf = 0;
    let last = 0;
    let seen = picture.shade;
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      if (last) pass(Math.min(0.05, (ms - last) / 1000));
      last = ms;
      picture.paint(el, address, top, ms / 1000, still);
      // The words have to change in the very frame in which the picture does.
      const next = picture.shade;
      if (next !== seen) flushSync(() => cast(next));
      seen = next;
    };
    const eye = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf);
      last = 0;
      if (entry?.isIntersecting) raf = requestAnimationFrame(loop);
    });
    eye.observe(box);
    return () => {
      sizes.disconnect();
      eye.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [picture, address, still, pass, cast]);
  // The mark on the bow is lettered with the fonts.
  useEffect(() => picture.spoil(), [picture, fonts]);

  const { part } = now;
  return (
    <div className="how-tale">
      <div ref={view} className="how-view" data-shade={shade}>
        <canvas ref={canvas} role="img" aria-label={describe(now)} />
        <div ref={words} className="how-words">
          <Headline key={part.moment} label={part.title} splits={part.splits} left={part.moment === 'crew' ? now.left : 1} className="how-title" />
          <p className="lead how-line">{part.text}</p>
        </div>
        <BetrayalWord act={act} />
      </div>
      <div className="how-dial">
        <div className="dial" style={{ '--at': dial } as CSSProperties}>
          <p className="how-name">
            <label htmlFor={id} className="label">One voyage</label>
            <button type="button" className="link" onClick={playing ? stop : again}>{playing ? 'Stop' : dial === 0 ? 'Play' : 'Play again'}</button>
          </p>
          {/* The handle says the same aloud, and only when somebody moves it. */}
          <output htmlFor={id} className="small" aria-live="off">{now.says}</output>
          <input id={id} type="range" min={0} max={1} step={0.005} value={dial} aria-valuetext={`${part.title}, ${now.says}`} onChange={(e) => turn(Number(e.target.value))} />
        </div>
        <ol className="how-stops">
          {PARTS.map((p) => (
            <li key={p.moment} style={{ '--at': p.at } as CSSProperties}>
              <button type="button" aria-current={p === part ? 'step' : undefined} onClick={() => turn(p.at)}>{p.name}</button>
            </li>
          ))}
        </ol>
        <p className="how-example">An example, not a real voyage: the numbers are made up.</p>
      </div>
    </div>
  );
}
