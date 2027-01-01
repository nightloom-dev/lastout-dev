'use client';

import { shorten } from '../shared/format';
import { parseTokens, TOKENS_PATH } from '../shared/market';
import { Button, ErrorText } from '../shared/ui';
import { useLoad, type Load } from '../shared/use-load';
import type { CaptainView } from './captains';
import type { VoyageLog } from './metrics';

/** What the list of captains and the page of one captain say in the same way. */

export function Wait({ load }: { load: Load<unknown> }) {
  if (load.data !== undefined) return null;
  if (!load.error) return <p role="status">Loading…</p>;
  return <div className="flex flex-col items-start gap-2"><ErrorText>{load.error}</ErrorText><Button onClick={load.retry}>Retry</Button></div>;
}

export const signed = (n: number) => `${n > 0 ? '+' : ''}${n}%`;
export const nameOf = (c: CaptainView) => (c.handle ? `@${c.handle}` : shorten(c.wallet));
export const pageOf = (c: CaptainView) => `/c/${c.handle ? `@${c.handle}` : c.wallet}`;
export const atSea = (c: CaptainView) => c.voyages.filter((v) => v.phase !== 'closed');
export const cleanExits = (c: CaptainView) => c.voyages.filter((v) => v.exit === 'clean').length;
/** Every window of a ship is a place for one of the crew: 223 are drawn. */
export const fillOf = (v: VoyageLog) => Math.min(1, v.crew / 223);

export type NameOfToken = (mint: string) => string;
/** Only the names of the tokens. Without them a ship goes by the address of its token. */
export function useTokenNames(): NameOfToken {
  const tokens = useLoad(TOKENS_PATH, parseTokens, null).data;
  return (mint) => tokens?.find((t) => t.mint === mint)?.symbol ?? shorten(mint);
}
