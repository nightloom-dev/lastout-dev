'use client';

import type { VoyageView } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useOpened } from '../shared/dazzle/ui/hooks';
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
      <label>
        <span className="small">Card</span>
        <select className="field" value={card} onChange={(e) => pick(e.target.value)}>
          {cards.map((c) => <option key={c.id} value={c.id}>{c.type} virtual card{c.last4 ? ` •••• ${c.last4}` : ''}</option>)}
        </select>
      </label>
      <p className="warning">▲ Money loaded onto a card cannot be returned.</p>
      <p className="aside-note">
        Sells everything you hold of this token. Your wallet asks once to sign the sale and the transfer of USDC to the card.
      </p>
      <Button className="w-full" disabled={busy} onClick={start}>Sell and load the card</Button>
    </>
  );
}

/** The form takes the focus onto itself, so a held Enter sells nothing. */
function Opened({ close, children }: { close: () => void; children: ReactNode }) {
  return <div className="adding card-form" role="group" aria-label="Card for the sale" {...useOpened(close)}>{children}</div>;
}

/** What the owner of the wallet sees: nothing without a live card, unless a transfer still waits to be repeated. */
export function CardExitView({ cards, screen, open, card, toggle, pick, start, repeat }: {
  cards: ExitCard[]; screen: ExitScreen; open: boolean; card: string;
  toggle: () => void; pick: (id: string) => void; start: () => void; repeat?: () => void;
}) {
  const { busy, status, error, unsent } = screen;
  if (!cards.length && !unsent) return null;
  return (
    <div className="go-more">
      {!unsent && (
        <Button className="pale" aria-expanded={open} disabled={busy} onClick={toggle}>Exit to a virtual card</Button>
      )}
      {open && !unsent && (
        <Opened close={() => { if (!busy) toggle(); }}>
          <CardChoice cards={cards} card={card} busy={busy} pick={pick} start={start} />
        </Opened>
      )}
      {status && <p role="status" className="small adding">{status}</p>}
      {error && <ErrorText>{error}</ErrorText>}
      {unsent && !busy && (
        <>
          <p className="small adding">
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
