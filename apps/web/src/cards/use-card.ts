'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../shared/api';
import { useSession } from '../shared/wallet';
import type { CardCode, CardDetails, CardRow, CardState, CardTransaction } from './view';

const POLL_MS = 30_000;
const SHOW_MS = 60_000;

/** What only the owner may see. It lives in this state, on the screen, and nowhere else. */
export type Secret = { details: CardDetails } | { walletLink: string | null } | { codes: CardCode[] };

interface Seen {
  id: string;
  state?: CardState;
  history: CardTransaction[];
  secret?: Secret;
  error: string;
  stale: string;
  busy: boolean;
}
const NOTHING: Seen = { id: '', history: [], error: '', stale: '', busy: false };

/**
 * One card. All that is known of it is kept together with its id: an answer that comes after
 * another card was chosen is dropped, and the secrets of one card never stand next to the name of another.
 */
export function useCard(card: CardRow | undefined, news: number, gone: () => Promise<void>) {
  const { prove } = useSession();
  const [last, setSeen] = useState(NOTHING);
  const id = card?.id ?? '';
  const seen = last.id === id ? last : NOTHING;
  const { secret, busy } = seen;
  const path = `/api/cards/${encodeURIComponent(id)}`;
  const sandbox = card?.mode === 'sandbox';

  const put = useCallback((part: Partial<Seen>) => setSeen((now) => (now.id === id ? { ...now, ...part } : now)), [id]);
  const load = useCallback(async () => {
    try {
      const [{ card: state }, { transactions: history }] = await Promise.all([
        api<{ card: CardState }>(path), api<{ transactions: CardTransaction[] }>(`${path}/transactions`),
      ]);
      put({ state, history, stale: '' });
    } catch (e) {
      put({ stale: (e as Error).message });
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
    const timer = setTimeout(() => put({ secret: undefined }), SHOW_MS);
    return () => clearTimeout(timer);
  }, [secret, put]);

  const run = async (step: () => Promise<unknown>) => {
    if (busy) return; // the buttons stay enabled: a disabled one would lose the keyboard focus
    put({ busy: true, error: '' });
    await step().then(load, (e: Error) => put({ error: e.message || 'The wallet did not sign the message.' }));
    put({ busy: false });
  };
  const post = (action: string, body?: object) => () => void run(() => api(`${path}/${action}`, 'POST', body));
  const show = (read: () => Promise<Secret>) => () => void run(async () => {
    const secret = await read();
    put({ secret });
  });
  /** Details and the wallet link of a live card need a new signature each time. */
  const reveal = (action: string) => show(async () => api<Secret>(`${path}/${action}`, 'POST', sandbox ? undefined : await prove('card_details')));
  const buy = (outcome: 'approved' | 'declined') => post('purchase', { amount: '3500000', merchant: 'Coffee shop', outcome });
  return {
    ...seen,
    hide: () => put({ secret: undefined }),
    acts: {
      details: reveal('details'),
      codes: show(() => api<Secret>(`${path}/codes`)),
      wallet: reveal('wallet-link'),
      freeze: post('freeze'),
      unfreeze: post('unfreeze'),
      topup: post('topup', { amount: '10000000' }),
      activate: post('activate'),
      coffee: buy('approved'),
      decline: buy('declined'),
    },
  };
}
