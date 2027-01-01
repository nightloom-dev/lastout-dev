'use client';

import { useLayoutEffect, useRef } from 'react';
import { usd } from '../shared/format';
import { ErrorText } from '../shared/ui';
import type { HeldCard, Secret } from './use-card';
import type { CardDetails, CardRow } from './view';

/** A coffee and what the bank takes for it. */
const COFFEE = 3_800_000n;
type Act = keyof HeldCard['acts'];

const isPending = (card: CardRow, held: Pick<HeldCard, 'state'>) => held.state?.activationPending ?? card.activationPending;

/** The one thing to do next. Everything else is under it. */
export function nextAct(card: CardRow, held: Pick<HeldCard, 'state'>): Act {
  if (held.state?.frozen) return 'unfreeze';
  if (card.mode === 'live') return 'details';
  if (isPending(card, held)) return 'activate';
  return BigInt(held.state?.balance ?? 0) < COFFEE ? 'topup' : 'coffee';
}

/** Every button the card has now, in the order of the page. Some wait until the card is switched on. */
function actsOf(card: CardRow, held: HeldCard): [act: Act, name: string, needsActive?: boolean][] {
  const { state } = held;
  const acts: ReturnType<typeof actsOf> = [];
  if (card.mode === 'sandbox') {
    acts.push(['topup', 'Add $10']);
    if (isPending(card, held)) acts.push(['activate', 'Switch on now']);
    acts.push(['coffee', 'Buy a coffee for $3.50', true], ['decline', 'Try a declined payment', true]);
  }
  acts.push(['details', 'Show details', true], ['codes', 'Payment codes']);
  if (state?.walletMethod === 'link') acts.push(['wallet', 'Apple Pay / Google Pay', true]);
  if (state) acts.push(state.frozen ? ['unfreeze', 'Unfreeze'] : ['freeze', 'Freeze']);
  return acts;
}

interface Props { card: CardRow; held: HeldCard }

/** What is on the card, how it is, and the next thing to do. */
export function CardSum({ card, held }: Props) {
  const { state, busy, error, stale } = held;
  const pending = isPending(card, held);
  const status = busy ? 'Working…' : !state ? (stale ? 'Unavailable' : 'Loading…') : pending ? 'Waiting for the first top-up, then switches on in a few minutes' : state.frozen ? 'Frozen: payments are blocked' : 'Active';
  const next = actsOf(card, held).find(([act]) => act === nextAct(card, held));
  return (
    <>
      <p className="vc-of">{card.mode === 'sandbox' && <span className="plate-label small">Sandbox</span>} {card.type} virtual card</p>
      <h2 className="sum" tabIndex={-1} data-arrive>{state?.balance ? usd(state.balance) : '$—'}</h2>
      <p role="status" className="why">{status}</p>
      {next && (state || stale) && <button key={next[0]} type="button" className="slab go calm-go" disabled={next[2] && pending} onClick={held.acts[next[0]]}>{next[1]}</button>}
      {error && <ErrorText>{error}</ErrorText>}
      {stale && <ErrorText>{stale} What you see may be old.</ErrorText>}
    </>
  );
}

/** The other buttons, what they open, and the payments. */
export function CardMore({ card, held }: Props) {
  const pending = isPending(card, held);
  const next = nextAct(card, held);
  return (
    <>
      {held.secret && <SecretBox secret={held.secret} hide={held.hide} />}
      {(held.state || held.stale) && (
        <div className="vc-more">
          {actsOf(card, held).filter(([act]) => act !== next).map(([act, name, needsActive]) => (
            <button key={act} type="button" className="slab" disabled={needsActive && pending} onClick={held.acts[act]}>{name}</button>
          ))}
        </div>
      )}
      <div className="vc-history">
        <h2 className="label">History</h2>
        {held.history.length ? (
          <ul>
            {held.history.map((t) => (
              <li key={t.id}>
                <span>{t.description ?? 'Payment'}</span>
                {t.status === 'declined' && <span className="vc-refused">Declined</span>}
                <b>{usd(t.amount)}</b>
              </li>
            ))}
          </ul>
        ) : <p className="soft">{held.state ? 'No payments yet.' : held.stale ? 'Unavailable' : 'Loading…'}</p>}
      </div>
    </>
  );
}

export const cardName = (card: CardRow, { state }: Pick<HeldCard, 'state'>) =>
  `${card.mode === 'sandbox' ? 'Sandbox ' : ''}${card.type} virtual card${state?.last4 ? ` •••• ${state.last4}` : ''}`;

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
    <div ref={box} tabIndex={-1} role="group" aria-label="Only for you" className="vc-secret">
      {'details' in secret && <Details details={secret.details} />}
      {'codes' in secret && (secret.codes.length
        ? <ul>{secret.codes.map((c) => <li key={c.receivedAt + c.code}><b className="vc-code">{c.code}</b> <span className="soft">{new Date(c.receivedAt).toLocaleTimeString('en-US')}</span></li>)}</ul>
        : <p>No codes in the last 30 minutes.</p>)}
      {'walletLink' in secret && (secret.walletLink?.startsWith('https://')
        ? <p><a className="link" href={secret.walletLink} target="_blank" rel="noreferrer">Add to the wallet of this phone</a>. The link works once and only on a phone: open this page there.</p>
        : <p>Add this card by hand in your wallet app, with the number from “Show details”.</p>)}
      <button type="button" className="link back" onClick={hide}>Hide (hides itself in a minute)</button>
    </div>
  );
}

function Details({ details: d }: { details: CardDetails }) {
  if (d.detailsUrl?.startsWith('https://')) return <a className="link" href={d.detailsUrl} target="_blank" rel="noreferrer">Open the secure page with the card details (works once)</a>;
  const rows = [['Number', d.number?.replace(/(.{4})(?=.)/g, '$1 ')], ['Expires', d.expiry], ['CVV', d.cvv], ['Name', d.name], ['Billing address', d.billingAddress]];
  return (
    <dl className="lines">
      {rows.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}
