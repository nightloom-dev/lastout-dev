'use client';

import type { VoyageListOutput } from '@lastout/core';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../shared/api';
import { Counters } from '../shared/counters';
import { Frame } from '../shared/dazzle/ui/Frame';
import { useSide } from '../shared/dazzle/ui/hooks';
import { ShipPicture } from '../shared/dazzle/ui/Pictures';
import { Plastic } from '../shared/dazzle/ui/Plastic';
import { shorten } from '../shared/format';
import { linksFor } from '../shared/site-header';
import { Button, ErrorText } from '../shared/ui';
import { useLoad } from '../shared/use-load';
import { SignIn, useSession } from '../shared/wallet';
import { WalletButton, Wallets } from '../shared/wallet-menu';
import { CardMore, cardName, CardSum, nextAct } from './card-panel';
import { IssueButton, IssueForm, useIssue } from './issue-form';
import { useCard } from './use-card';
import type { CardList, CardRow } from './view';
import './cards.css';

const MOST = 3;
type Mode = CardRow['mode'];

const readVoyages = (json: unknown) => (json as VoyageListOutput).voyages;

export function CardHub() {
  const path = usePathname();
  const side = useSide();
  const { me } = useSession();
  const [list, setList] = useState<CardList>();
  const [error, setError] = useState('');
  /** The last news of each card: a new number makes the card on the screen read itself again. */
  const [news, setNews] = useState<Record<string, number>>({});
  const [asked, setMode] = useState<Mode>();
  /** The sandbox card on the screen. Null: a new one is being chosen. */
  const [picked, pick] = useState<string | null>();
  const [paints, setPaints] = useState<Record<string, string>>({});

  const load = useCallback(() => api<CardList>('/api/cards')
    .then((r) => { setList(r); setError(''); return r; }, (e: Error) => { setError(e.message); return undefined; }), []);
  const reload = useCallback(async () => void await load(), [load]);
  useEffect(() => void load(), [load, me?.wallet]);

  const some = Boolean(list?.cards.length);
  useEffect(() => {
    if (!some) return;
    const source = new EventSource('/api/cards/stream');
    source.onmessage = ({ data }: MessageEvent<string>) => setNews((n) => ({ ...n, [data]: (n[data] ?? 0) + 1 }));
    return () => source.close();
  }, [some, me?.wallet]);

  const of = (mode: Mode) => list?.cards.filter((c) => c.mode === mode && c.status !== 'failed') ?? [];
  const mode = asked ?? (of('live').length ? 'live' : 'sandbox');
  const cards = of(mode);
  const card = mode === 'live' ? cards[0] : picked === null ? undefined : cards.find((c) => c.id === picked) ?? cards[0];
  const held = useCard(card, news[card?.id ?? ''] ?? 0, reload);
  const issued = async () => {
    const known = new Set(list?.cards.map((c) => c.id));
    const fresh = (await load())?.cards.find((c) => !known.has(c.id))?.id;
    pick(fresh);
    setPaints(({ new: chosen, ...rest }) => (chosen && fresh ? { ...rest, [fresh]: chosen } : rest));
  };
  const order = { live: useIssue('live', issued), sandbox: useIssue('sandbox', issued) }[mode];

  const boats = useLoad('/api/voyages', readVoyages, null).data?.slice(0, 5) ?? [];
  const canvas = card?.id ?? 'new';
  const paint = paints[canvas] ?? boats[Math.max(0, cards.indexOf(card!)) % (boats.length || 1)]?.pda ?? canvas;
  const details = held.secret && 'details' in held.secret && held.secret.details.number ? held.secret.details : null;

  const canIssue = Boolean(list && !card && list.open[mode] && (mode === 'sandbox' || me?.liveCardAllowed));
  const pending = held.state?.activationPending ?? card?.activationPending;
  const modes = (
    <div className="choice vc-modes" role="group" aria-label="Which money">
      {(['sandbox', 'live'] as const).map((m) => <button key={m} type="button" aria-pressed={m === mode} onClick={() => setMode(m)}>{m === 'live' ? 'Live' : 'Sandbox'}</button>)}
    </div>
  );
  const failed = error && <><ErrorText>{error}</ErrorText><Button className="vc-again" onClick={reload}>Try again</Button></>;
  const pier = () => {
    if (!list) return failed || <p role="status" className="why">Loading…</p>;
    if (card) return side
      ? <section className="vc-card" aria-label={cardName(card, held)}><CardSum card={card} held={held} /><CardMore card={card} held={held} /></section>
      : <CardSum card={card} held={held} />;
    const title = mode === 'live' ? 'For invited captains' : list.open.sandbox ? 'Try a virtual card' : 'Nothing to try yet';
    return (
      <>
        <h2 className="title verdict" tabIndex={-1} data-arrive>{title}</h2>
        {!list.open[mode] ? (
          <>
            <p className="why">{mode === 'live' ? 'Live cards are not open yet. Shares of fees are counted all the same.' : 'The sandbox is not open yet.'}</p>
            {mode === 'live' ? <Link className="slab go calm-go" href="/me">See your earnings</Link> : <Link className="slab go calm-go" href="/how">How a voyage works</Link>}
          </>
        ) : canIssue ? (
          <>
            <p className="why">{mode === 'live' ? 'It spends real dollars. Your share of the fees is its money.' : 'A play card with play money, no wallet needed. Nothing here can pay in a shop.'}</p>
            {side && <IssueForm order={order} />}
            <IssueButton order={order} />
          </>
        ) : me === undefined ? <p role="status" className="why">Loading…</p> : !me ? <div className="why"><SignIn /></div> : (
          <>
            <p className="why">Live cards are open to invited captains.{list.open.sandbox && ' You can try everything in the sandbox.'}</p>
            {list.open.sandbox && <button type="button" className="slab go calm-go" onClick={() => setMode('sandbox')}>Try the sandbox</button>}
          </>
        )}
      </>
    );
  };

  return (
    <Frame
      className="vc"
      links={linksFor(path)}
      notes={<Counters />}
      wallet={(short) => <WalletButton short={short} />}
      wallets={(what) => <Wallets what={what} />}
      pierLabel="Your virtual card"
      plate={mode === 'live' ? 'Live' : 'Sandbox'}
      plateSwitch={modes}
      scene={`${mode}/${canvas}/${card ? nextAct(card, held) : ''}`}
      pier={<>{list && failed}{pier()}</>}
    >
      <section className="vc-sea">
        <h1 className="visually-hidden">Virtual Card Hub</h1>
        {!side && modes}
        <div className="vc-holder">
          <Plastic address={paint} state={!card ? 'blank' : pending ? 'waiting' : held.state?.frozen ? 'frozen' : 'live'} back={details !== null} last4={held.state?.last4 ?? card?.last4} details={details} />
          {held.deed && (
            <p className="vc-slip" data-refused={held.deed.refused || undefined} aria-hidden>
              <b>{held.deed.refused ? 'Declined' : held.deed.sum}</b>
              <span>{held.deed.text}</span>
            </p>
          )}
        </div>
        {mode === 'sandbox' && cards.length > 0 && (
          <div className="choice vc-cards" role="group" aria-label="Your sandbox cards">
            {cards.map((c) => {
              const last4 = (c === card && held.state?.last4) || c.last4;
              return <button key={c.id} type="button" aria-pressed={c === card} onClick={() => pick(c.id)}>{last4 ? `•••• ${last4}` : c.type === 'online' ? 'Online' : 'Standard'}</button>;
            })}
            {cards.length < MOST ? list?.open.sandbox && <button type="button" aria-pressed={!card} onClick={() => pick(null)}>New card</button>
              : <p className="small">Three sandbox cards are the most for one guest.</p>}
          </div>
        )}
        {boats.length > 0 && (
          <div className="vc-paint">
            <h2 id="paint-title">Paint it like</h2>
            <ul aria-labelledby="paint-title">
              {boats.map((v) => (
                <li key={v.pda}>
                  <button type="button" aria-pressed={v.pda === paint} aria-label={`The ship of ${v.captainHandle ? `@${v.captainHandle}` : shorten(v.captain)}, voyage ${shorten(v.pda)}`} onClick={() => setPaints((p) => ({ ...p, [canvas]: v.pda }))}>
                    <ShipPicture address={v.pda} turn={0} mirror={0} pad={0} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {!side && card && <section className="band vc-page vc-card" aria-label={cardName(card, held)}>{mode === 'sandbox' && <p className="plate-label small">Sandbox</p>}<CardMore card={card} held={held} /></section>}
      {!side && canIssue && <div className="band vc-page"><IssueForm order={order} /></div>}
      <About open={list?.open} />
    </Frame>
  );
}

const COSTS = [
  ['a payment below $50', '$0.30'], ['a payment not in US dollars', '$0.40'], ['on top for a shop abroad', '1–2%'],
  ['a 3-D Secure check', '$0.20'], ['a declined payment', '$0.10'],
] as const;

/** What it costs and where its limits are. Said before anybody has one. */
function About({ open }: { open?: CardList['open'] }) {
  return (
    <section className="vc-about" aria-label="Costs and limits">
      <div>
        <h2 className="head">What the bank takes</h2>
        <dl>{COSTS.map(([what, sum]) => <div key={what}><dt>{what}</dt><dd>{sum}</dd></div>)}</dl>
      </div>
      <div className="vc-rules">
        <h2 className="head">What to know</h2>
        {open?.live === false && <p><b>Live cards are not open yet.</b> Shares of fees are counted all the same: see <Link className="link" href="/me">your earnings</Link>.</p>}
        {open?.sandbox === false && <p><b>The sandbox is not open yet,</b> so there is nothing to try here now. Meanwhile, see <Link className="link" href="/how">how a voyage works</Link>.</p>}
        <p><b>Money goes one way.</b> Money on a card can be spent, but it cannot be moved back. That is why fees wait until you ask for them.</p>
        <p><b>What is on it is its limit.</b> A shop can never take more. A top-up of $800 or more is looked at by a person first.</p>
        <p><b>The sandbox is for play.</b> Play cards hold play money. Nothing there can pay in a shop.</p>
      </div>
    </section>
  );
}
