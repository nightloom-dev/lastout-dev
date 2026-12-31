'use client';

import type { CardPayment, VoyageView } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../shared/api';
import { usd } from '../shared/format';
import { useSession } from '../shared/wallet';
import { Button, ErrorText } from '../shared/ui';
import { PaymentExpired, repeatTransfer, sellForCard, sendTransfer, type CardTransfer } from './card-exit';
import type { Mint } from './chain';

export interface ExitCard { id: string; mode: 'live' | 'sandbox'; type: string; status: string; last4: string | null }

/** Money from a sale can go only to a live card that was not cancelled. */
export const liveCards = (cards: ExitCard[]) => cards.filter((c) => c.mode === 'live' && c.status !== 'failed');

export function CardChoice({ cards, card, busy, pick, start }: {
  cards: ExitCard[]; card: string; busy: boolean; pick: (id: string) => void; start: () => void;
}) {
  return (
    <>
      <label className="flex flex-col gap-1 text-sm">
        Card
        <select className="rounded-box border border-line bg-page px-3 py-2 text-base" value={card} onChange={(e) => pick(e.target.value)}>
          {cards.map((c) => <option key={c.id} value={c.id}>{c.type} virtual card{c.last4 ? ` •••• ${c.last4}` : ''}</option>)}
        </select>
      </label>
      <p className="text-warn">▲ Money loaded onto a card cannot be returned.</p>
      <p className="text-sm text-muted">
        Sells everything you hold of this token. Your wallet asks once to sign the sale and the transfer of USDC to the card.
      </p>
      <Button disabled={busy} onClick={start}>Sell and load the card</Button>
    </>
  );
}

/** «Exit to a virtual card»: shown only to the signed-in owner of a live card. Evacuate does not depend on it. */
export function CardExit({ voyage, mint, changed }: { voyage: VoyageView; mint: Mint; changed: () => void }) {
  const { publicKey, signTransaction, signAllTransactions } = useWallet();
  const { me } = useSession();
  const wallet = publicKey?.toBase58();
  const owner = Boolean(wallet && me?.wallet === wallet);
  const [cards, setCards] = useState<ExitCard[]>([]);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  /** A sale is done and its transfer is not: only the transfer may be repeated. */
  const [unsent, setUnsent] = useState<CardTransfer>();
  const key = useRef({ of: '', value: '' });

  useEffect(() => {
    if (!owner) return;
    let live = true;
    api<{ cards: ExitCard[] }>('/api/cards').then(
      (list) => { if (live) setCards(liveCards(list.cards)); },
      () => {}, // without the list there is only the ordinary exit
    );
    return () => { live = false; };
  }, [owner]);

  if (!owner || (!cards.length && !unsent)) return null;
  const card = picked || cards[0]?.id || '';

  const run = async (step: () => Promise<CardPayment>) => {
    setBusy(true);
    setError('');
    try {
      const { cardAmount } = await step();
      setUnsent(undefined);
      setStatus(`✓ Sent to your card: ${usd(cardAmount)} will be on it once the card service sees the payment.`);
    } catch (e) {
      setStatus('');
      setError((e as Error).message || 'The wallet did not sign.');
      if (e instanceof PaymentExpired) setUnsent(undefined);
    }
    setBusy(false);
    changed();
  };

  const start = () => run(async () => {
    if (!signAllTransactions) throw new Error('This wallet cannot sign two transactions at once. Use Evacuate.');
    setStatus('Preparing the sale and the card payment…');
    const transfer = await sellForCard({
      voyage, mint, wallet: wallet!, cardId: card, signAll: signAllTransactions,
      keyFor: (maxPay) => {
        const of = `${card}:${maxPay}`;
        if (key.current.of !== of) key.current = { of, value: crypto.randomUUID() };
        return key.current.value;
      },
      onSign: (p) => setStatus(`Sign both in your wallet: the sale and ${usd(p.payAmount)} for the card. The card gets ${usd(p.cardAmount)}.`),
    }).catch((e: Error) => {
      throw new Error(`${e.message} Nothing was sent to the card.`, { cause: e });
    });
    key.current = { of: '', value: '' }; // this payment belongs to a sale that is done
    setUnsent(transfer);
    setStatus('Sold. Sending the USDC to your card…');
    await sendTransfer(transfer);
    return transfer.payment;
  });

  const repeat = () => run(async () => {
    setStatus('Checking the first transfer…');
    await repeatTransfer(unsent!, wallet!, signTransaction!);
    return unsent!.payment;
  });

  return (
    <div className="flex flex-col items-start gap-3">
      {!unsent && (
        <Button aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}>Exit to a virtual card</Button>
      )}
      {open && !unsent && <CardChoice cards={cards} card={card} busy={busy} pick={setPicked} start={() => void start()} />}
      {status && <p role="status">{status}</p>}
      {error && <ErrorText>{error}</ErrorText>}
      {unsent && !busy && (
        <>
          <p>
            The USDC is still in your wallet. You can send {usd(unsent.payment.payAmount)} to the card again until{' '}
            {new Date(unsent.payment.expiresAt).toLocaleString('en-US')}. Keep this page open.
          </p>
          <Button disabled={!signTransaction} onClick={() => void repeat()}>Repeat the transfer</Button>
        </>
      )}
    </div>
  );
}
