'use client';

import { MIN_PAYOUT } from '@lastout/core';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../shared/api';
import { shorten, usd } from '../shared/format';
import { Button, ErrorText, Panel } from '../shared/ui';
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
      {me === undefined ? <p role="status">Loading…</p> : me ? <Earnings /> : <SignIn />}
    </div>
  );
}

function Earnings() {
  const [data, setData] = useState<EarningsView>();
  const [error, setError] = useState('');
  const load = useCallback(() => api<EarningsView>('/api/me/earnings').then((d) => { setData(d); setError(''); }, (e: Error) => setError(e.message)), []);
  useEffect(() => {
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p role="status">Loading…</p>;
  return (
    <>
      {error && <ErrorText>{error} The numbers below may be old.</ErrorText>}
      <Balance data={data} reload={load} />
      <Panel title="Your share of the crew's trades">
        {data.shares.length ? (
          <ul className="flex flex-col gap-2">
            {data.shares.map((s) => (
              <li key={s.signature} className="flex flex-wrap justify-between gap-2">
                <a className="underline" href={`https://solscan.io/tx/${s.signature}`} target="_blank" rel="noreferrer">{shorten(s.signature)}</a>
                <span className="text-muted">80% of the {micro(s.fee)} fee</span>
                <span>{micro(s.amount)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">Nothing yet. You earn when passengers of your voyage trade.</p>}
      </Panel>
      {data.payouts.length > 0 && (
        <Panel title="Payouts">
          <ul className="flex flex-col gap-2">
            {data.payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2">
                <time dateTime={p.at}>{p.at.slice(0, 10)}</time><span className="text-muted">{PAYOUT_STATUS[p.status]}</span><span>{usd(p.amount)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

/** One share may be less than a cent, so the list shows all six digits, as the explorer does. */
const micro = (amount: string) => `$${amount.padStart(7, '0').replace(/(\d{6})$/, '.$1')}`;

function Balance({ data, reload }: { data: EarningsView; reload: () => Promise<void> }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [card] = data.cards;
  const balance = BigInt(data.balance);
  const goal = BigInt(card?.minimum ?? MIN_PAYOUT.online);
  const percent = balance >= goal ? 100 : Number(balance * 100n / goal);
  const open = data.payouts.some((p) => ['created', 'processing', 'no_funds'].includes(p.status));

  const payout = async () => {
    setBusy(true);
    setMessage('');
    await api('/api/me/payout', 'POST', { cardId: card!.id }).catch((e: Error) => setMessage(e.message));
    await reload();
    setBusy(false);
  };
  return (
    <Panel title="Balance">
      <p className="text-3xl font-semibold">{usd(data.balance)}</p>
      <label className="mt-3 block text-muted">
        {percent < 100 ? `${usd(goal - balance)} more to the next payout of ${usd(goal)}` : 'Ready for a payout'}
        <progress className="mt-1 block w-full accent-accent" max={100} value={percent}>{percent}%</progress>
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
