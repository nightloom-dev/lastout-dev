'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../shared/api';
import { Button, ErrorText, Panel } from '../shared/ui';
import { SignIn, useSession } from '../shared/wallet';
import { CardPanel } from './card-panel';
import { IssueForm } from './issue-form';
import type { CardList, CardRow } from './view';

export function CardHub() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Virtual Card Hub</h1>
      <Hub />
    </div>
  );
}

function Hub() {
  const { me } = useSession();
  const [list, setList] = useState<CardList>();
  const [error, setError] = useState('');
  /** The last news of each card: a new number makes its panel read the card again. */
  const [news, setNews] = useState<Record<string, number>>({});

  const load = useCallback(() => api<CardList>('/api/cards')
    .then((r) => { setList(r); setError(''); }, (e: Error) => setError(e.message)), []);
  useEffect(() => void load(), [load, me?.wallet]);

  const some = Boolean(list?.cards.length);
  useEffect(() => {
    if (!some) return;
    const source = new EventSource('/api/cards/stream');
    source.onmessage = ({ data }: MessageEvent<string>) => setNews((n) => ({ ...n, [data]: (n[data] ?? 0) + 1 }));
    return () => source.close();
  }, [some, me?.wallet]);

  const failed = error && <div className="flex flex-wrap items-center gap-3"><ErrorText>{error}</ErrorText><Button onClick={() => void load()}>Try again</Button></div>;
  if (!list) return failed || <p role="status">Loading…</p>;
  const of = (mode: CardRow['mode']) => list.cards.filter((c) => c.mode === mode && c.status !== 'failed')
    .map((c) => <CardPanel key={c.id} card={c} news={news[c.id] ?? 0} gone={load} />);
  const live = of('live');
  const sandbox = of('sandbox');
  return (
    <>
      {failed}
      <h2 className="text-xl font-semibold">Your virtual card</h2>
      {live}
      {!live.length && (
        <Panel title="For invited captains">
          {!list.open.live ? <p>Live cards are not open yet. Shares of fees are counted all the same: see <Link className="underline" href="/me">your earnings</Link>.</p>
            : me === undefined ? <p role="status">Loading…</p> : !me ? <SignIn />
            : me.liveCardAllowed ? <IssueForm mode="live" done={load} />
              : <p className="text-muted">Live cards are open to invited captains.{list.open.sandbox && ' You can try everything in the sandbox below.'}</p>}
        </Panel>
      )}

      <h2 className="text-xl font-semibold">Sandbox</h2>
      <p className="text-muted">Play cards with play money, no wallet needed. Nothing here can pay in a shop.</p>
      {sandbox}
      {!list.open.sandbox ? <p>The sandbox is not open yet, so there is nothing to try here now. Meanwhile, see <Link className="underline" href="/how">how a voyage works</Link>.</p>
        : sandbox.length < 3 ? <Panel title="New sandbox card"><IssueForm mode="sandbox" done={load} /></Panel>
        : <p className="text-muted">Three sandbox cards are the most for one guest.</p>}
    </>
  );
}
