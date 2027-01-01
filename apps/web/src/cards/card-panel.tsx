'use client';

import { useLayoutEffect, useRef } from 'react';
import { usd } from '../shared/format';
import { Button, ErrorText, Panel } from '../shared/ui';
import { useCard, type Secret } from './use-card';
import type { CardDetails, CardRow } from './view';

export function CardPanel({ card, news, gone }: { card: CardRow; news: number; gone: () => Promise<void> }) {
  const { state, history, secret, error, stale, busy, acts, hide } = useCard(card, news, gone);
  const sandbox = card.mode === 'sandbox';
  const pending = state?.activationPending ?? card.activationPending;
  const status = busy ? 'Working…' : !state ? 'Loading…' : pending ? 'Waiting for the first top-up, then switches on in a few minutes' : state.frozen ? 'Frozen: payments are blocked' : 'Active';
  return (
    <Panel title={`${sandbox ? 'Sandbox ' : ''}${card.type} virtual card${state?.last4 ? ` •••• ${state.last4}` : ''}`}>
      {sandbox && <p className="mb-2 inline-block rounded-box border border-warn px-2 text-warn">Sandbox</p>}
      <p className="text-3xl font-semibold">{state?.balance ? usd(state.balance) : '$—'}</p>
      <p role="status" className="text-muted">{status}</p>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={pending} onClick={acts.details}>Show details</Button>
        <Button onClick={acts.codes}>Payment codes</Button>
        {state?.walletMethod === 'link' && <Button disabled={pending} onClick={acts.wallet}>Apple Pay / Google Pay</Button>}
        {state && <Button onClick={state.frozen ? acts.unfreeze : acts.freeze}>{state.frozen ? 'Unfreeze' : 'Freeze'}</Button>}
      </div>
      {sandbox && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={acts.topup}>Add $10</Button>
          {pending && <Button onClick={acts.activate}>Switch on now</Button>}
          <Button disabled={pending} onClick={acts.coffee}>Buy a coffee for $3.50</Button>
          <Button disabled={pending} onClick={acts.decline}>Try a declined payment</Button>
        </div>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      {stale && <ErrorText>{stale} What you see may be old.</ErrorText>}
      {secret && <SecretBox secret={secret} hide={hide} />}

      <h3 className="mt-4 font-semibold">History</h3>
      {history.length ? (
        <ul className="flex flex-col gap-1">
          {history.map((t) => (
            <li key={t.id} className="flex flex-wrap justify-between gap-2">
              <span className="min-w-0 break-words">{t.description ?? 'Payment'}</span>
              {t.status === 'declined' && <span className="text-danger">Declined</span>}
              <span>{usd(t.amount)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">No payments yet.</p>}
    </Panel>
  );
}

function SecretBox({ secret, hide }: { secret: Secret; hide: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // The keyboard goes to what has just opened, and back to the button when it closes.
  useLayoutEffect(() => {
    const opener = document.activeElement;
    const mine = box.current;
    mine?.focus();
    return () => { if (opener instanceof HTMLElement && mine?.contains(document.activeElement)) opener.focus(); };
  }, [secret]);
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label="Only for you" className="mt-4 rounded-box border border-line bg-page p-3">
      {'details' in secret && <Details details={secret.details} />}
      {'codes' in secret && (secret.codes.length
        ? <ul>{secret.codes.map((c) => <li key={c.receivedAt + c.code}><span className="text-xl font-semibold">{c.code}</span> <span className="text-muted">{new Date(c.receivedAt).toLocaleTimeString('en-US')}</span></li>)}</ul>
        : <p>No codes in the last 30 minutes.</p>)}
      {'walletLink' in secret && (secret.walletLink?.startsWith('https://')
        ? <p><a className="underline" href={secret.walletLink} target="_blank" rel="noreferrer">Add to the wallet of this phone</a>. The link works once and only on a phone: open this page there.</p>
        : <p>Add this card by hand in your wallet app, with the number from “Show details”.</p>)}
      <button type="button" className="mt-2 text-muted underline" onClick={hide}>Hide (hides itself in a minute)</button>
    </div>
  );
}

function Details({ details: d }: { details: CardDetails }) {
  if (d.detailsUrl?.startsWith('https://')) return <a className="underline" href={d.detailsUrl} target="_blank" rel="noreferrer">Open the secure page with the card details (works once)</a>;
  const rows = [['Number', d.number?.replace(/(.{4})(?=.)/g, '$1 ')], ['Expires', d.expiry], ['CVV', d.cvv], ['Name', d.name], ['Billing address', d.billingAddress]];
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4">
      {rows.filter(([, value]) => value).map(([label, value]) => <div key={label} className="contents"><dt className="text-muted">{label}</dt><dd className="break-words">{value}</dd></div>)}
    </dl>
  );
}
