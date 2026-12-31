'use client';

import { MIN_PAYOUT } from '@lastout/core';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { api } from '../shared/api';
import { shorten, usd } from '../shared/format';
import { Button, ErrorText, Panel } from '../shared/ui';
import { useLoad, type Load } from '../shared/use-load';
import { SignIn, useSession } from '../shared/wallet';
import type { EarningsView } from './view';

const PAYOUT_STATUS: Record<EarningsView['payouts'][number]['status'], string> = {
  created: 'Sending', processing: 'On its way', completed: 'On the card', failed: 'Returned to your balance', no_funds: 'Delayed, will be sent soon',
};
const REFRESH_MS = 10_000;

export function MeScreen() {
  const { me, signOut } = useSession();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">My earnings</h1>
        {me && <button type="button" className="text-muted underline" onClick={() => void signOut()}>Sign out {shorten(me.wallet)}</button>}
      </div>
      {me === undefined ? <p role="status">Loading…</p> : me ? <Earnings /> : (
        <>
          <p>Connect the wallet you launch voyages with to see your share of the trading fees and to take it to a virtual card.</p>
          <SignIn />
        </>
      )}
    </div>
  );
}

/** A link or a date, what happened, the amount. On a phone the text goes below, and the amounts stay in one column. */
function Row({ first, text, amount }: { first: ReactNode; text: string; amount: string }) {
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-4 sm:grid-cols-[1fr_1fr_auto]">
      <span>{first}</span>
      <span className="order-last col-span-2 text-muted sm:order-none sm:col-span-1">{text}</span>
      <span className="text-right">{amount}</span>
    </li>
  );
}

// Our own route answers in the shape of the contract.
const parseEarnings = (json: unknown) => json as EarningsView;

function Earnings() {
  const load = useLoad('/api/me/earnings', parseEarnings, REFRESH_MS);
  const { data, error } = load;

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p role="status">Loading…</p>;
  return (
    <>
      {error && <ErrorText>{error} The numbers below may be old.</ErrorText>}
      <Balance data={data} loadedAt={load.loadedAt} retry={load.retry} />
      <Panel title="Your share of the crew's trades">
        {data.shares.length ? (
          <ul className="flex flex-col gap-2">
            {data.shares.map((s) => (
              <Row key={s.signature} text={`80% of the ${micro(s.fee)} fee`} amount={micro(s.amount)}
                first={<a className="underline" href={`https://solscan.io/tx/${s.signature}`} target="_blank" rel="noreferrer">{shorten(s.signature)}</a>} />
            ))}
          </ul>
        ) : <p className="text-muted">Nothing yet. You earn when passengers of your voyage trade. <Link className="underline" href="/launch">Launch a voyage</Link></p>}
      </Panel>
      {data.payouts.length > 0 && (
        <Panel title="Payouts">
          <ul className="flex flex-col gap-2">
            {data.payouts.map((p) => (
              <Row key={p.id} first={<time dateTime={p.at}>{p.at.slice(0, 10)}</time>} text={PAYOUT_STATUS[p.status]} amount={usd(p.amount)} />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

/** One share may be less than a cent, so the list shows all six digits, as the explorer does. */
const micro = (amount: string) => `$${amount.padStart(7, '0').replace(/(\d{6})$/, '.$1')}`;

/** The browser paints a bar in its own colors until it is told otherwise. */
const BAR = 'appearance-none overflow-hidden rounded-box bg-line [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-accent';

function Balance({ data, loadedAt, retry }: { data: EarningsView } & Pick<Load<EarningsView>, 'loadedAt' | 'retry'>) {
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
    <Panel title="Balance">
      <p className="text-3xl font-semibold">{usd(data.balance)}</p>
      <label className="mt-3 block text-muted">
        {percent < 100 ? `${usd(goal - balance)} more to the next payout of ${usd(goal)}` : open ? 'The next payout opens when this one arrives' : 'Ready for a payout'}
        <progress className={`mt-1 block h-2 w-full ${BAR}`} max={100} value={percent}>{percent}%</progress>
      </label>
      <div className="mt-4 flex flex-col items-start gap-2">
        {card ? (
          <Button disabled={busy || open || percent < 100} onClick={() => void payout()}>
            {open ? 'Payout on its way' : `Pay out to virtual card${card.last4 ? ` •••• ${card.last4}` : ''}`}
          </Button>
        ) : <p>A payout needs a live virtual card. <a className="underline" href="/cards">Open the card hub</a></p>}
        {message && <ErrorText>{message}</ErrorText>}
      </div>
    </Panel>
  );
}
