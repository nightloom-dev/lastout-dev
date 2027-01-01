'use client';

import Link from 'next/link';
import { useState } from 'react';
import { LoadStates } from '../shared/block';
import { large, price } from '../shared/dazzle/words';
import type { MarketToken } from '../shared/market';
import type { Load } from '../shared/use-load';
import { STOCK_NOTICE } from './lock-limits';
import { change, trending } from './view';

/** What could sail next: the trending tokens, or whatever the market lists under the word that was typed. */
export function Radar({ load }: { load: Load<MarketToken[]> }) {
  const [word, setWord] = useState('');
  const key = word.trim().toLowerCase();
  const shown = trending(load.data?.filter((t) => `${t.symbol} ${t.mint}`.toLowerCase().includes(key)) ?? []);
  return (
    <section aria-label="Live Radar" className="radar">
      <div className="band-head">
        <h2 className="title">Live Radar</h2>
        <p className="lead">What people trade right now. Any of these can take a crew once a captain locks money in it.</p>
        {Boolean(load.data?.length) && (
          <input type="search" className="field" placeholder="Ticker or mint address" aria-label="Find a token or a stock" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" spellCheck={false} />
        )}
      </div>
      <LoadStates load={load} said="ships-said by-stripes" isEmpty={(d) => !d.length} empty="The market lists no tokens right now.">
        {() => (shown.length ? <ul>{shown.map((t) => <Listing key={t.mint} token={t} />)}</ul>
          : <p role="status" className="ships-said by-stripes">The market lists nothing called “{word.trim()}”.</p>)}
      </LoadStates>
      {shown.some((t) => t.stock) && <p className="ships-said small by-stripes">{STOCK_NOTICE}</p>}
    </section>
  );
}

function Listing({ token: t }: { token: MarketToken }) {
  return (
    <li className="by-stripes">
      <p className="d-name"><b className="label">{t.symbol}</b><span>{t.stock ? 'US stock' : 'token'}</span></p>
      <p>
        {typeof t.price === 'number' && <b>{price(t.price)}</b>}
        {typeof t.change24h === 'number' && <span>{change(t.change24h)} in 24 h</span>}
      </p>
      <p className="d-deep">{typeof t.volume24h === 'number' && <><b>{large(t.volume24h)}</b><span>traded in 24 h</span></>}</p>
      <Link href={`/launch?mint=${encodeURIComponent(t.mint)}`} className="d-go" aria-label={`Launch ${t.symbol}`}>Launch</Link>
    </li>
  );
}
