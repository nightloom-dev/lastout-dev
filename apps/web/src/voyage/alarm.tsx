'use client';

import type { TradeView, VoyageOutput, VoyageView } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../shared/api';
import { AlarmBand } from '../shared/dazzle/ui/Alarm';
import { AlarmSlot } from '../shared/dazzle/ui/alarm-slot';
import { parseTokens, TOKENS_PATH } from '../shared/market';
import { useLoad } from '../shared/use-load';
import { useSession } from '../shared/wallet';
import { readMint, type Mint } from './chain';
import { followEvents, useChainNow } from './live';
import { lockEnd, seatOf } from './scene';
import { parseVoyages, phaseOf, tokenName } from './view';

const LIST_MS = 10_000;
const TOKENS_MS = 30_000;
/** How long to wait before asking again for what was not answered. */
const AGAIN_MS = 5_000;

type Crews = Readonly<Record<string, readonly TradeView[]>>;
interface Alarm { voyage: VoyageView; seat: { paid: number; units: bigint } }

/** Ships whose horn has sounded and whose captain is still there. The row may know of a horn before the chain time gets to it. */
export const hornedShips = (voyages: readonly VoyageView[], now: number): VoyageView[] =>
  voyages.filter((v) => !v.closedAt && (v.hornAt !== null || phaseOf(v, now) !== 'active'));

/**
 * The ship these wallets have to leave first: the one with the least time left, and after those the ones whose captain can
 * sell already. The ship on the screen is left out, because its own page says it all.
 */
export function alarmOf(
  { voyages, crews, wallets, watching, now }: { voyages: readonly VoyageView[]; crews: Crews; wallets: readonly string[]; watching: string | null; now: number },
): Alarm | null {
  const alarms = hornedShips(voyages, now).flatMap((voyage) => {
    const seat = voyage.pda === watching ? null : seatOf(crews[voyage.pda] ?? [], wallets);
    return seat ? [{ voyage, seat }] : [];
  });
  const over = ({ voyage }: Alarm) => Number(lockEnd(voyage) <= now);
  return alarms.sort((a, b) => over(a) - over(b) || lockEnd(a.voyage) - lockEnd(b.voyage))[0] ?? null;
}

/** The seat in dollars at the price of the market. Undefined while the price or the mint is not known. */
export function seatInDollars({ paid, units }: Alarm['seat'], price: number | null | undefined, mint: Pick<Mint, 'decimals' | 'multiplier'> | undefined) {
  if (typeof price !== 'number' || !mint) return undefined;
  return { paid: paid / 1e6, worth: (Number(units) / 10 ** mint.decimals) * mint.multiplier * price };
}

/** The trades of these ships. They are read once and again on demand: nobody boards after the horn, and a sale is an event. */
function useCrews(ships: string): { crews: Crews; reread: () => void } {
  const [crews, setCrews] = useState<Crews>({});
  const [round, setRound] = useState(0);
  const reread = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    if (!ships) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    for (const pda of ships.split(',')) {
      api<VoyageOutput>(`/api/voyages/${pda}`).then(
        ({ trades }) => { if (live) setCrews((last) => ({ ...last, [pda]: trades })); },
        () => { if (live) timer ??= setTimeout(reread, AGAIN_MS); },
      );
    }
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [ships, round, reread]);
  return { crews, reread };
}

/** Asks until there is an answer. The function it returns gives up. */
export function untilAnswered<T>(ask: () => Promise<T>, tell: (answer: T) => void): () => void {
  let live = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const again = () => {
    ask().then(
      (answer) => { if (live) tell(answer); },
      () => { if (live) timer = setTimeout(again, AGAIN_MS); },
    );
  };
  again();
  return () => {
    live = false;
    clearTimeout(timer);
  };
}

/** The decimals of a token. Without them the band says everything but what the seat is worth. */
function useMint(address: string | undefined): Mint | undefined {
  const [mint, setMint] = useState<Mint>();
  useEffect(() => (address ? untilAnswered(() => readMint(address), setMint) : undefined), [address]);
  return mint?.address === address ? mint : undefined;
}

/**
 * Watches the ships on which the visitor has a seat, on every page. Once the horn of one of them has sounded, the pages get
 * the band with the clock and the way to that ship.
 */
export function AlarmWatch({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const { publicKey } = useWallet();
  const path = usePathname();
  // A seat needs a wallet and no signature, so a wallet that is only connected is warned as well.
  const own = [...new Set([me?.wallet, publicKey?.toBase58()])].filter((w) => w !== undefined).join(',');
  const wallets = useMemo(() => own.split(',').filter(Boolean), [own]);

  const list = useLoad(own ? '/api/voyages' : null, parseVoyages, LIST_MS);
  const voyages = list.data?.voyages ?? [];
  const skew = useRef(0);
  skew.current = list.data?.skew ?? skew.current;
  const now = useChainNow(skew.current);
  const { crews, reread } = useCrews(hornedShips(voyages, now).map((v) => v.pda).join(','));
  const relist = list.retry;
  useEffect(() => {
    if (!wallets.length) return;
    return followEvents('/api/stream', {
      // What happened while the tab was away is not repeated.
      opened: () => {
        relist();
        reread();
      },
      event: (event) => {
        if (event.type === 'horn' || event.type === 'captain_exited') relist();
        if (event.type === 'trade' && wallets.includes(event.wallet)) reread();
      },
    });
  }, [wallets, relist, reread]);

  const alarm = alarmOf({ voyages, crews, wallets, watching: /^\/v\/([^/]+)/.exec(path)?.[1] ?? null, now });
  const tokens = useLoad(alarm ? TOKENS_PATH : null, parseTokens, TOKENS_MS);
  const mint = useMint(alarm?.voyage.mint);
  const price = tokens.data?.find((t) => t.mint === alarm?.voyage.mint)?.price;
  const seat = alarm ? seatInDollars(alarm.seat, price, mint) : undefined;

  // The band is read out as it appears, so it waits for the name of the token, unless the names cannot be had.
  const pda = tokens.data || tokens.error ? alarm?.voyage.pda : undefined;
  const symbol = alarm && tokenName(alarm.voyage.mint, tokens.data);
  const until = alarm && lockEnd(alarm.voyage);
  const total = alarm && alarm.voyage.headstartSecs * 1000;
  const { paid, worth } = seat ?? {};
  // This component wakes every second, the pages under it only when the band has something else to say.
  const band = useMemo(() => pda && symbol && until && total ? (
    <AlarmBand
      key={pda} symbol={symbol} href={`/v/${pda}`} until={until} total={total} now={() => Date.now() + skew.current}
      seat={paid !== undefined && worth !== undefined ? { paid, worth } : undefined}
    />
  ) : null, [pda, symbol, until, total, paid, worth]);
  return <AlarmSlot value={band}>{children}</AlarmSlot>;
}
