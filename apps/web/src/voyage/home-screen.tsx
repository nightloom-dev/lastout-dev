'use client';

import { APP_NAME } from '@lastout/core';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import { Block, LoadStates } from '../shared/block';
import { Counters } from '../shared/counters';
import { Frame } from '../shared/dazzle/ui/Frame';
import { hour } from '../shared/dazzle/words';
import { parseTokens, TOKENS_PATH } from '../shared/market';
import { linksFor } from '../shared/site-header';
import { Button } from '../shared/ui';
import { useLoad } from '../shared/use-load';
import { useChainNow } from './live';
import { isStock, LockLimits, STOCK_NOTICE } from './lock-limits';
import { Radar } from './radar';
import { FeaturedVoyage, Ships } from './ships';
import { useFeed } from './use-feed';
import { activeShips, eventText, parseVoyages, phaseOf, tokenName } from './view';
import { WalletButton, Wallets } from '../shared/wallet-menu';

/** All ships, what happens to them and what could sail next. */
export function HomeScreen() {
  const voyages = useLoad(`/api/voyages`, parseVoyages, 10_000);
  const tokens = useLoad(TOKENS_PATH, parseTokens, 30_000);
  const feed = useFeed();
  const now = useChainNow(voyages.data?.skew ?? 0);
  const path = usePathname();
  const unseen = useRef<HTMLElement>(null);
  const names = (pda: string) => {
    const voyage = voyages.data?.voyages.find((v) => v.pda === pda);
    return voyage ? tokenName(voyage.mint, tokens.data) : 'A voyage';
  };
  const atSea = activeShips(voyages.data?.voyages ?? [], now);
  const first = atSea[0];
  const pier = first ? <FeaturedVoyage voyage={first} now={now} tokens={tokens.data} /> : voyages.data ? (
    <>
      <p className="pier-ship"><b>No ship at sea</b></p>
      <h2 className="title verdict">The sea is empty</h2>
      <p className="why">Lock your own money first, and a crew can follow you.</p>
      <Link href="/launch" className="slab go">Launch a voyage</Link>
    </>
  ) : (
    <>
      <p className="pier-ship"><b>{voyages.error ? 'No answer' : 'Looking out'}</b></p>
      <p className="why">{voyages.error ? 'The ships could not be read, so there is nothing to board yet.' : 'The first ship of the list will stand here.'}</p>
      {voyages.error && <Button className="go" onClick={voyages.retry}>Try again</Button>}
    </>
  );
  return (
    <Frame
      links={linksFor(path)}
      className="ships-page"
      notes={<Counters />}
      pier={pier}
      pierLabel="Featured voyage"
      tone={first && phaseOf(first, now) !== 'active' ? 'night' : 'day'}
      wallet={(short) => <WalletButton short={short} />}
      wallets={(what) => <Wallets what={what} />}
      away={unseen}
      scene={first?.pda}
    >
      {/* The page has no large picture of the first ship, so the pier always names it, and on a phone keeps to one line. */}
      <i ref={unseen} hidden />
      <div className="ships">
        <div className="ships-top">
          <h1 className="label">{APP_NAME}</h1>
          <p>The captain leaves last: the crew is warned before the lead can sell.</p>
        </div>
        <Ships load={voyages} now={now} tokens={tokens.data} current={first?.pda} />
        {tokens.data && (tokens.error || tokens.stale) && atSea.length > 0 && (
          <p className="ships-said small by-stripes">Prices of the ships are from {hour(tokens.loadedAt)}.</p>
        )}
        <div className="records">
          <section aria-label="Events" className="log">
            <h2 className="head">Events</h2>
            <LoadStates load={feed} said="log-said" isEmpty={(d) => !d.length} empty="No new events since you opened the page.">
              {(events) => (
                <ol>
                  {events.map((e, i) => (
                    <li key={events.length - i} className="by-stripes" data-kind={e.type}>
                      <span>{eventText(e, 'pda' in e ? names(e.pda) : '')}</span>
                      {'at' in e && <time dateTime={e.at}>{hour(Date.parse(e.at))}</time>}
                    </li>
                  ))}
                </ol>
              )}
            </LoadStates>
          </section>
          <section id="limits" aria-labelledby="limits-title" className="limits">
            <h2 id="limits-title" className="head">What the lock can’t do</h2>
            <LockLimits />
            {atSea.some((v) => isStock(v.mode, tokens.data?.find((t) => t.mint === v.mint))) && <p className="small">{STOCK_NOTICE}</p>}
          </section>
        </div>
        <div className="ships-market">
          <Block title="Live Radar" load={tokens} isEmpty={(d) => !d.length} empty="The market lists no tokens right now.">
            {(d) => <Radar tokens={d} />}
          </Block>
        </div>
      </div>
    </Frame>
  );
}
