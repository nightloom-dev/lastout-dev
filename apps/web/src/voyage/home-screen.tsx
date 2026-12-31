'use client';

import { APP_NAME, type VoyageListOutput } from '@lastout/core';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Block } from '../shared/block';
import { parseTokens, TOKENS_PATH } from '../shared/market';
import { useLoad } from '../shared/use-load';
import { Radar } from './radar';
import { FeaturedVoyage, ShipList } from './ships';
import { useFeed } from './use-feed';
import { activeShips, eventText, tokenName } from './view';

// Our own route answers in the shape of the contract.
const parseVoyages = (json: unknown) => {
  const list = json as VoyageListOutput;
  return { voyages: list.voyages, skew: Date.parse(list.chainTime) - Date.now() };
};

/** The time of the chain, ticking every second. */
function useChainNow(skew: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now + skew;
}

const NoShips = () => (
  <p>
    No voyage is locked right now. <Link href="/launch" className="underline">Launch the first one</Link> or
    read <Link href="/how" className="underline">how the lock works</Link>.
  </p>
);

export function HomeScreen() {
  const voyages = useLoad(`/api/voyages`, parseVoyages, 10_000);
  const tokens = useLoad(TOKENS_PATH, parseTokens, 30_000);
  const feed = useFeed();
  const now = useChainNow(voyages.data?.skew ?? 0);
  const names = (pda: string) => {
    const voyage = voyages.data?.voyages.find((v) => v.pda === pda);
    return voyage ? tokenName(voyage.mint, tokens.data) : 'A voyage';
  };
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{APP_NAME}</h1>
        <p className="text-muted">The captain leaves last: the crew is warned before the lead can sell.</p>
      </div>
      {/* One column on a phone, with the featured voyage first. */}
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_3fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4 lg:order-2">
          <Block title="Featured voyage" load={voyages} isEmpty={(d) => !activeShips(d.voyages, now).length} empty={<NoShips />}>
            {(d) => <FeaturedVoyage voyage={activeShips(d.voyages, now)[0]!} now={now} tokens={tokens.data} />}
          </Block>
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:order-1">
          <Block title="Active Ships" load={voyages} isEmpty={(d) => !activeShips(d.voyages, now).length} empty={<NoShips />}>
            {(d) => <ShipList ships={activeShips(d.voyages, now)} now={now} tokens={tokens.data} />}
          </Block>
          <Block title="Live Radar" load={tokens} isEmpty={(d) => !d.length} empty="The market lists no tokens right now.">
            {(d) => <Radar tokens={d} />}
          </Block>
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:order-3">
          <Block title="Events" load={feed} isEmpty={(d) => !d.length} empty="No new events since you opened the page.">
            {(events) => (
              <ul className="flex flex-col gap-2 text-sm">
                {events.map((e, i) => <li key={events.length - i}>{eventText(e, 'pda' in e ? names(e.pda) : '')}</li>)}
              </ul>
            )}
          </Block>
        </div>
      </div>
    </div>
  );
}
