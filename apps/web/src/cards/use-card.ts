'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../shared/api';
import { usd } from '../shared/format';
import { useSession } from '../shared/wallet';
import type { CardCode, CardDetails, CardRow, CardState, CardTransaction } from './view';

const POLL_MS = 30_000;
const SHOW_MS = 60_000;
/** As long as the stripes of the note over the card need to open and to close: see `vc-slip`. */
const DEED_MS = 2200;

/** What only the owner may see. It lives in this state, on the screen, and nowhere else. */
export type Secret = { details: CardDetails } | { walletLink: string | null } | { codes: CardCode[] };

/** What has just happened to the card. */
interface Deed { sum: string; text: string; refused: boolean }

interface Seen {
  id: string;
  state?: CardState;
  history: CardTransaction[];
  secret?: Secret;
  deed?: Deed;
  error: string;
  stale: string;
  busy: boolean;
}
const NOTHING: Seen = { id: '', history: [], error: '', stale: '', busy: false };

/**
 * The card that is on the screen. All that is known of it is kept together with its id: an answer that comes after
 * another card was chosen is dropped, and the secrets of one card never stand next to the name of another.
 */
export function useCard(card: CardRow | undefined, news: number, gone: () => Promise<void>) {
  const { prove } = useSession();
  const [last, setSeen] = useState(NOTHING);
  const id = card?.id ?? '';
  const seen = last.id === id ? last : NOTHING;
  const { secret, deed, busy } = seen;
  const path = `/api/cards/${encodeURIComponent(id)}`;
  const sandbox = card?.mode === 'sandbox';

  const put = useCallback((part: (now: Seen) => Partial<Seen>) => setSeen((now) => (now.id === id ? { ...now, ...part(now) } : now)), [id]);
  const load = useCallback(async () => {
    try {
      const [{ card: state }, { transactions: history }] = await Promise.all([
        api<{ card: CardState }>(path), api<{ transactions: CardTransaction[] }>(`${path}/transactions`),
      ]);
      put((was) => {
        const fresh = was.state && history.find((t) => !was.history.some((h) => h.id === t.id));
        return { state, history, stale: '', deed: fresh ? { sum: usd(fresh.amount), text: fresh.description ?? 'Payment', refused: fresh.status === 'declined' } : was.deed };
      });
    } catch (e) {
      put(() => ({ stale: (e as Error).message }));
      await gone(); // after a reset of the sandbox the card is not in the list any more
    }
  }, [path, gone, put]);
  useEffect(() => setSeen((now) => (now.id === id ? now : { ...NOTHING, id })), [id]);
  useEffect(() => {
    if (!id) return;
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [id, load, news]);
  useEffect(() => {
    if (!secret) return;
    const timer = setTimeout(() => put(() => ({ secret: undefined })), SHOW_MS);
    return () => clearTimeout(timer);
  }, [secret, put]);
  useEffect(() => {
    if (!deed) return;
    const timer = setTimeout(() => put(() => ({ deed: undefined })), DEED_MS);
    return () => clearTimeout(timer);
  }, [deed, put]);

  const run = async (step: () => Promise<unknown>) => {
    if (busy) return; // the buttons stay enabled: a disabled one would lose the keyboard focus
    put(() => ({ busy: true, error: '' }));
    await step().then(load, (e: Error) => put(() => ({ error: e.message || 'The wallet did not sign the message.' })));
    put(() => ({ busy: false }));
  };
  const post = (action: string, body?: object) => () => void run(() => api(`${path}/${action}`, 'POST', body));
  const show = (read: () => Promise<Secret>) => () => void run(async () => {
    const secret = await read();
    put(() => ({ secret }));
  });
  /** Details and the wallet link of a live card need a new signature each time. */
  const reveal = (action: string) => show(async () => api<Secret>(`${path}/${action}`, 'POST', sandbox ? undefined : await prove('card_details')));
  const buy = (outcome: 'approved' | 'declined') => post('purchase', { amount: '3500000', merchant: 'Coffee shop', outcome });
  return {
    ...seen,
    hide: () => put(() => ({ secret: undefined })),
    acts: {
      details: reveal('details'),
      codes: show(() => api<Secret>(`${path}/codes`)),
      wallet: reveal('wallet-link'),
      freeze: post('freeze'),
      unfreeze: post('unfreeze'),
      topup: () => void run(async () => {
        await api(`${path}/topup`, 'POST', { amount: '10000000' });
        put(() => ({ deed: { sum: '+$10.00', text: 'came in', refused: false } }));
      }),
      activate: post('activate'),
      coffee: buy('approved'),
      decline: buy('declined'),
    },
  };
}
export type HeldCard = ReturnType<typeof useCard>;
