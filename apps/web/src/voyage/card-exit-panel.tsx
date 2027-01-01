'use client';

import type { VoyageView } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { useEffect, useState } from 'react';
import { api } from '../shared/api';
import { usd } from '../shared/format';
import { useSession } from '../shared/wallet';
import { Button, ErrorText } from '../shared/ui';
import { cardExit, IDLE, type ExitScreen } from './card-exit';
import type { Mint } from './chain';

export interface ExitCard { id: string; mode: 'live' | 'sandbox'; type: string; status: string; last4: string | null }

/** Money from a sale can go only to a live card that was not cancelled. */
export const liveCards = (cards: ExitCard[]) => cards.filter((c) => c.mode === 'live' && c.status !== 'failed');

/** Without the list there is only the ordinary exit. */
export const fetchLiveCards = () => api<{ cards: ExitCard[] }>('/api/cards').then((list) => liveCards(list.cards), () => []);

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

/** What the owner of the wallet sees: nothing without a live card, unless a transfer still waits to be repeated. */
export function CardExitView({ cards, screen, open, card, toggle, pick, start, repeat }: {
  cards: ExitCard[]; screen: ExitScreen; open: boolean; card: string;
  toggle: () => void; pick: (id: string) => void; start: () => void; repeat?: () => void;
}) {
  const { busy, status, error, unsent } = screen;
  if (!cards.length && !unsent) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      {!unsent && (
        <Button aria-expanded={open} disabled={busy} onClick={toggle}>Exit to a virtual card</Button>
      )}
      {open && !unsent && <CardChoice cards={cards} card={card} busy={busy} pick={pick} start={start} />}
      {status && <p role="status">{status}</p>}
      {error && <ErrorText>{error}</ErrorText>}
      {unsent && !busy && (
        <>
          <p>
            The transfer was not confirmed. You can send {usd(unsent.payment.payAmount)} to the card again until{' '}
            {new Date(unsent.payment.expiresAt).toLocaleString('en-US')}. Keep this page open.
          </p>
          <Button disabled={!repeat} onClick={repeat}>Repeat the transfer</Button>
        </>
      )}
    </div>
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
  const [screen, setScreen] = useState(IDLE);
  const [exit] = useState(() => cardExit((change) => setScreen((old) => ({ ...old, ...change }))));

  useEffect(() => {
    if (!owner) return;
    let live = true;
    void fetchLiveCards().then((list) => { if (live) setCards(list); });
    return () => { live = false; };
  }, [owner]);

  if (!owner) return null;
  const card = picked || cards[0]?.id || '';
  const { unsent } = screen;

  return (
    <CardExitView
      cards={cards} screen={screen} open={open} card={card} toggle={() => setOpen(!open)} pick={setPicked}
      start={() => void exit.start({ voyage, mint, wallet: wallet!, cardId: card, signAll: signAllTransactions }, changed)}
      repeat={unsent && signTransaction && (() => void exit.repeat(unsent, wallet!, signTransaction, changed))}
    />
  );
}
