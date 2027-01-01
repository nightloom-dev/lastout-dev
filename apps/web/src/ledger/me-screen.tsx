'use client';

import { MIN_FIRST_STANDARD_PAYOUT, MIN_PAYOUT } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { api } from '../shared/api';
import { CAPTAIN_SHARE } from '../shared/dazzle/money';
import { useDesk, useSide } from '../shared/dazzle/ui/hooks';
import { ShipPicture } from '../shared/dazzle/ui/Pictures';
import { Plastic } from '../shared/dazzle/ui/Plastic';
import { shorten, usd } from '../shared/format';
import { SiteFrame } from '../shared/site-frame';
import { Button, ErrorText } from '../shared/ui';
import { useLoad, type Load } from '../shared/use-load';
import { SignIn, useSession } from '../shared/wallet';
import type { EarningsView } from './view';
import './me.css';

const PAYOUT_STATUS: Record<EarningsView['payouts'][number]['status'], string> = {
  created: 'Sending', processing: 'On its way', completed: 'On the card', failed: 'Returned to your balance', no_funds: 'Delayed, will be sent soon',
};
const REFRESH_MS = 10_000;
/** More shares than this wait behind a button: below them are the name and the alarm. */
const SHOWN = 8;

// Our own route answers in the shape of the contract.
const parseEarnings = (json: unknown) => json as EarningsView;

/** What a captain has earned. `children` are the settings of a signed-in captain, which belong to other modules. */
export function MeScreen({ children }: { children: ReactNode }) {
  const { me, signOut } = useSession();
  const load = useLoad(me ? '/api/me/earnings' : null, parseEarnings, REFRESH_MS);
  const scene = me ? 'balance' : me === null ? 'guest' : undefined;
  return (
    <SiteFrame className="me" pierLabel="Your fees" scene={scene} pier={me ? <Balance wallet={me.wallet} load={load} /> : me === null ? <Guest /> : <p role="status" className="why">Loading…</p>}>
      <div className="mine">
        <h1 className="page-title">My earnings</h1>
        {me && (
          <>
            {load.data && <Earnings data={load.data} />}
            <div className="mine-settings">{children}</div>
            <p className="mine-foot"><button type="button" className="link" onClick={() => void signOut()}>Sign out {shorten(me.wallet)}</button></p>
          </>
        )}
        {me === null && (
          <>
            <p className="lead mine-lead">Connect the wallet you launch voyages with to see your share of the trading fees and to take it to a virtual card.</p>
            <ul className="mine-list mine-first"><Nothing seed="guest" title="Your command" /></ul>
          </>
        )}
      </div>
    </SiteFrame>
  );
}

function Guest() {
  const { publicKey } = useWallet();
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>{publicKey ? 'One signature to see your fees' : 'Connect a wallet to see your fees'}</h2>
      <div className="mine-sign"><SignIn /></div>
    </>
  );
}

/** An empty place, and what would stand there. The ship has no paint yet. */
function Nothing({ seed, title }: { seed: string; title: string }) {
  return (
    <li className="m-none">
      <ShipPicture address={seed} turn={0} mirror={0} pad={0} lock={0} phase={0.3} className="m-ship" />
      <p><b>{title}</b><span>You earn when passengers of your voyage trade: {CAPTAIN_SHARE * 100}% of our fee on every trade they make.</span></p>
      <Link className="slab pale" href="/launch">Launch a voyage</Link>
    </li>
  );
}

function Earnings({ data }: { data: EarningsView }) {
  const [all, setAll] = useState(false);
  const shares = all ? data.shares : data.shares.slice(0, SHOWN);
  return (
    <>
      <section aria-label="Your share of the crew's trades">
        <h2 className="mine-head">Your share of the crew's trades</h2>
        <ul className="mine-list">
          {shares.map((s) => (
            <li key={s.signature} className="m-row">
              <ShipPicture address={s.pda} turn={0} mirror={0} pad={0} className="m-ship" />
              <a href={`https://solscan.io/tx/${s.signature}`} target="_blank" rel="noreferrer">{shorten(s.signature)}</a>
              <span>80% of the {micro(s.fee)} fee</span>
              <b className="label">{micro(s.amount)}</b>
            </li>
          ))}
          {!shares.length && <Nothing seed="captain" title="Nothing yet" />}
        </ul>
        {shares.length < data.shares.length && (
          <p className="mine-more"><button type="button" className="link" onClick={() => setAll(true)}>Show all {data.shares.length}</button></p>
        )}
      </section>
      {data.payouts.length > 0 && (
        <section aria-label="Payouts">
          <h2 className="mine-head">Payouts</h2>
          <ul className="mine-list">
            {data.payouts.map((p) => (
              <li key={p.id} className="m-row m-payout">
                <time dateTime={p.at}>{p.at.slice(0, 10)}</time>
                <span>{PAYOUT_STATUS[p.status]}</span>
                <b className="label">{usd(p.amount)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** One share may be less than a cent, so the list shows all six digits, as the explorer does. */
const micro = (amount: string) => `$${amount.padStart(7, '0').replace(/(\d{6})$/, '.$1')}`;

/** A new `standard` card has a higher first minimum: until that top-up the bank keeps it switched off. */
const isWaiting = (card: EarningsView['cards'][number]) => card.type === 'standard' && BigInt(card.minimum) === MIN_FIRST_STANDARD_PAYOUT;

function Balance({ wallet, load }: { wallet: string; load: Load<EarningsView> }) {
  const { data, error, loadedAt, stale, retry } = load;
  return (
    <section aria-label="Balance" className="balance">
      <h2 className="sum-of">Balance</h2>
      {data ? <Payout wallet={wallet} data={data} loadedAt={loadedAt} retry={retry} /> : !error && <p role="status">Loading…</p>}
      {error && <ErrorText>{error}{data && ' The numbers may be old.'}</ErrorText>}
      {error && <Button className="pale" onClick={retry}>Retry</Button>}
      {data && (error || stale) && <p className="small soft">Showing data from {new Date(loadedAt).toLocaleTimeString('en-US')}.</p>}
    </section>
  );
}

function Payout({ wallet, data, loadedAt, retry }: { wallet: string; data: EarningsView } & Pick<Load<EarningsView>, 'loadedAt' | 'retry'>) {
  const [desk, side] = [useDesk(), useSide()];
  const [message, setMessage] = useState('');
  // A payout keeps the button off until the numbers are newer than its answer.
  const [busyUntil, setBusyUntil] = useState(0);
  const busy = loadedAt < busyUntil;
  const [card] = data.cards;
  const balance = BigInt(data.balance);
  const goal = BigInt(card?.minimum ?? MIN_PAYOUT.online);
  const percent = balance >= goal ? 100 : Number(balance * 100n / goal);
  const open = data.payouts.some((p) => ['created', 'processing', 'no_funds'].includes(p.status));

  const payout = async () => {
    setBusyUntil(Infinity);
    setMessage('');
    await api('/api/me/payout', 'POST', { cardId: card!.id }).catch((e: Error) => setMessage(e.message));
    setBusyUntil(Date.now());
    retry();
  };
  return (
    <>
      <p className="sum" tabIndex={-1} data-arrive>{usd(data.balance)}</p>
      {side && <p className="why">{CAPTAIN_SHARE * 100}% of our fee on every trade your crews make.</p>}
      {desk && <Plastic className="my-card" address={data.shares[0]?.pda ?? wallet} state={!card ? 'blank' : isWaiting(card) ? 'waiting' : 'live'} last4={card?.last4} back={false} />}
      <label className="small to-payout">
        {percent < 100 ? `${usd(goal - balance)} more to the next payout of ${usd(goal)}` : open ? 'The next payout opens when this one arrives' : 'Ready for a payout'}
        <progress max={100} value={percent}>{percent}%</progress>
      </label>
      {card ? (
        <Button className="go" disabled={busy || open || percent < 100} onClick={() => void payout()}>
          {open ? 'Payout on its way' : `Pay out to virtual card${card.last4 ? ` •••• ${card.last4}` : ''}`}
        </Button>
      ) : (
        <>
          <p className="small">A payout needs a live virtual card.</p>
          <Link className="slab go" href="/cards">Open the card hub</Link>
        </>
      )}
      {message && <ErrorText>{message}</ErrorText>}
    </>
  );
}
