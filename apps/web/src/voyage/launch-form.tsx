import { useEffect, useRef, useState } from 'react';
import { hour, minutes, moment, price } from '../shared/dazzle/words';
import type { MarketToken } from '../shared/market';

/** The ticker in the field and the list under it. With `lift` an open list brings the field to the top of the window,
 * or the sheet at the bottom would cover it. What is typed is kept by the page: a choice of a wallet takes the pier away for a while. */
export function TokenPicker({ list, query, token, lift, onType, onPick }: {
  list: MarketToken[]; lift: boolean; query: string; token: MarketToken | null; onType: (query: string) => void; onPick: (token: MarketToken) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && lift) box.current?.scrollIntoView({ block: 'start' });
  }, [open, lift]);
  const found = list.filter((t) => t.symbol.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);
  const pick = (chosen: MarketToken) => {
    onPick(chosen);
    setOpen(false);
  };
  return (
    <div
      ref={box} className="token-box"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
    >
      <label>
        <span className="l-label">Token</span>
        <input
          role="combobox" aria-expanded={open && found.length > 0} aria-controls="launch-tokens" autoComplete="off" spellCheck={false}
          className="field" data-chosen={token !== null || undefined} placeholder="Ticker" value={query}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onChange={(e) => { onType(e.target.value); setOpen(true); }}
        />
      </label>
      {!open && token?.price && <span className="token-price">{price(token.price)}</span>}
      {open && found.length > 0 && (
        <ul id="launch-tokens" role="listbox" aria-label="Tokens" className="token-list by-stripes">
          {found.map((t) => (
            <li
              key={t.mint} role="option" aria-selected={t.mint === token?.mint} tabIndex={0}
              onClick={() => pick(t)} onKeyDown={(e) => { if (e.key === 'Enter') pick(t); }}
            >
              <span><b className="label">{t.symbol}</b>{t.stock && ' · stock'}</span>
              {t.price ? <span>{price(t.price)}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {open && !found.length && <p role="status" className="token-list token-none by-stripes">The market lists no token with this ticker.</p>}
    </div>
  );
}

/** One of a few lengths of time. The short words are a part of the full ones, so a voice command finds them too. */
export function Choice<T extends number>({ name, options, value, onChange }: {
  name: string; options: readonly (readonly [secs: T, full: string, short: string])[]; value: T; onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={name}>
      <p className="l-label" aria-hidden="true">{name}</p>
      <div className="l-choice">
        {options.map(([secs, full, short]) => (
          <label key={secs}>
            <input type="radio" name={name} aria-label={full} checked={value === secs} onChange={() => onChange(secs)} />
            {short}
          </label>
        ))}
      </div>
    </div>
  );
}

/** When the horn sounds by itself if the lock closes now, and when the captain may sell, ms. */
export function timesOf(now: number, headstart: number, duration: number) {
  const free = now + duration * 1000;
  return { horn: free - headstart * 1000, free };
}

/** The time of the voyage as one line: stripes while it is locked, solid while the crew leaves. */
export function TimeLine({ now, headstart, duration }: { now: number; headstart: number; duration: number }) {
  const { horn, free } = timesOf(now, headstart, duration);
  return (
    <div
      className="l-axis by-stripes" role="img"
      aria-label={`You lock at ${hour(now)}. The horn sounds by itself at ${moment(horn, now)}. The crew has ${minutes(headstart)} to leave. You may sell at ${moment(free, now)}.`}
    >
      <p><span>Lock now, </span>{hour(now)}</p>
      <p>Auto-horn <span>{moment(horn, now)}</span></p>
      <p>crew leaves, {headstart / 60} min</p>
      <p>you may sell <span>{moment(free, now)}</span></p>
    </div>
  );
}
