'use client';

import { MAX_IMPACT_BPS, WARN_IMPACT_BPS, type VoyageOutput, type VoyagePhase, type VoyageView } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Block } from '../shared/block';
import { BetrayalPanel } from './betrayal-panel';
import { CaptainPanel } from './captain-panel';
import { CardExit } from './card-exit-panel';
import { parseTokens, TOKENS_PATH } from '../shared/market';
import { useLoad } from '../shared/use-load';
import { Chart, parseCandles, type Mark } from './chart';
import { readHoldings, readMint, tokens, type Holdings, type Mint } from './chain';
import { afterHorn, useChainNow, watchVoyage } from './live';
import { isStock, LockLimits, STOCK_NOTICE } from './lock-limits';
import { ReplayPanel } from './replay-panel';
import { TradePanel } from './trade-panel';
import { captainName, countdown, duration, hornedAt, phaseOf, tokenName, tradeState } from './view';

const HOLDINGS_MS = 15_000;

// Our own route answers in the shape of the contract.
const parseVoyage = (json: unknown) => {
  const out = json as VoyageOutput;
  return { ...out, skew: Date.parse(out.chainTime) - Date.now() };
};

const PHASE_NAME: Record<VoyagePhase, [mark: string, word: string]> = {
  active: ['●', 'Active'], horn: ['▲', 'Horn'], unlocked: ['◇', 'Unlocked'], closed: ['✓', 'Closed'],
};

export function capacityText(impactBps: number | null): string {
  if (impactBps === null) return 'Not measured yet';
  // 100% is not a measured fall: it is reported when the market has no buyers for the whole volume.
  if (impactBps >= 10_000) return '✕ Full: the market would not take the whole crew selling at once right now';
  const level = impactBps > MAX_IMPACT_BPS ? '✕ Full' : impactBps > WARN_IMPACT_BPS ? '▲ Tight' : '✓ Room';
  return `${level}: if the whole crew sold at once, the price would move by ${(impactBps / 100).toFixed(2)}%`;
}

/** The token and what the lock, the captain and the wallet hold of it, read from the chain. */
function useChain(voyage: VoyageView | undefined, wallet: string | undefined) {
  const [state, setState] = useState<{ mint?: Mint; holdings?: Holdings & { wallet?: string }; error: string }>({ error: '' });
  const [version, setVersion] = useState(0);
  const { pda, captain, mint: address } = voyage ?? {};
  const mint = state.mint;
  useEffect(() => {
    if (!pda || !captain || !address) return;
    let live = true;
    const read = async () => {
      try {
        const known = mint?.address === address ? mint : await readMint(address);
        const holdings = await readHoldings(known, pda, captain, wallet);
        if (live) setState({ mint: known, holdings: { ...holdings, wallet }, error: '' });
      } catch (e) {
        if (live) setState((last) => ({ ...last, error: (e as Error).message }));
      }
    };
    void read();
    const timer = setInterval(read, HOLDINGS_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [pda, captain, address, wallet, mint, version]);
  const reread = useCallback(() => setVersion((n) => n + 1), []);
  // The balance of a wallet that was switched away from is not shown for the new one.
  const holdings = state.holdings?.wallet === wallet ? state.holdings : undefined;
  return { mint, holdings, error: state.error, reread };
}

function Lock({ voyage, now, mint, holdings }: { voyage: VoyageView; now: number; mint?: Mint; holdings?: Holdings }) {
  const phase = phaseOf(voyage, now);
  const amount = (units: string | undefined) => (mint && units !== undefined ? tokens(units, mint) : '–');
  return (
    <div className="flex flex-col gap-2">
      <p className="text-2xl font-semibold">
        <span aria-hidden="true">{PHASE_NAME[phase][0]} </span><span data-testid="voyage-phase">{PHASE_NAME[phase][1]}</span>
      </p>
      <p role="timer">{countdown(voyage, now)}</p>
      <p>Locked: <span data-testid="vault-balance">{amount(phase === 'closed' ? '0' : holdings?.vault)}</span></p>
      <p>Outside the lock, on the captain’s wallet: {amount(holdings?.captain)}</p>
      <p className="text-sm text-muted">
        Head start for the crew: {duration(voyage.headstartSecs * 1000)} · Captain {captainName(voyage)}
        {voyage.isGenesis && ' · Genesis Captain (our team)'}
      </p>
      <LockLimits />
    </div>
  );
}

export function VoyageScreen({ pda }: { pda: string }) {
  const load = useLoad(`/api/voyages/${encodeURIComponent(pda)}`, parseVoyage, 10_000);
  const market = useLoad(TOKENS_PATH, parseTokens, 30_000);
  const [horn, setHorn] = useState<string>();
  const reload = load.retry;
  const ticking = useChainNow(load.data?.skew ?? 0);
  const seen = load.data && afterHorn(load.data.voyage, ticking, horn);
  const wallet = useWallet().publicKey?.toBase58();
  const chain = useChain(load.data?.voyage, wallet);
  const balances = chain.reread;
  const captain = load.data?.voyage.captain;
  // Read through a ref: the stream is not opened anew when the wallet changes.
  const holders = useRef<(string | undefined)[]>([]);
  useEffect(() => {
    holders.current = [wallet, captain];
  }, [wallet, captain]);
  useEffect(
    () => watchVoyage(pda, { reread: reload, balances, holders: () => holders.current, horn: setHorn }),
    [pda, reload, balances],
  );
  const address = load.data?.voyage.mint;
  const token = market.data?.find((t) => t.mint === address);
  const trading = seen && tradeState(seen.voyage, seen.now);

  const lock = (
    <Block key="lock" title="Lock" load={load}>
      {() => <Lock voyage={seen!.voyage} now={seen!.now} mint={chain.mint} holdings={chain.holdings} />}
    </Block>
  );
  const bridge = chain.mint && seen && wallet === seen.voyage.captain && (
    <Block key="captain" title="Captain" load={load}>
      {() => (
        <CaptainPanel
          key={`${seen.voyage.pda} ${wallet}`} voyage={seen.voyage} phase={phaseOf(seen.voyage, seen.now)}
          mint={chain.mint!} holdings={chain.holdings} changed={() => { reload(); chain.reread(); }}
        />
      )}
    </Block>
  );
  const capacity = <Block key="capacity" title="Capacity" load={load}>{({ voyage }) => <p>{capacityText(voyage.impactBps)}</p>}</Block>;
  const boarding = (
    <Block key="trade" title="Board or leave" load={{ ...load, data: chain.mint && load.data, error: load.error || chain.error, retry: () => { reload(); chain.reread(); } }}>
      {({ trades }) => (
        <TradePanel
          voyage={seen!.voyage} mint={chain.mint!} holdings={chain.holdings} trades={trades}
          {...trading!} unlock={countdown(seen!.voyage, seen!.now)}
          changed={() => { reload(); chain.reread(); }}
        >
          <CardExit
            key={`${seen!.voyage.pda} ${wallet}`} voyage={seen!.voyage} mint={chain.mint!}
            changed={() => { reload(); chain.reread(); }}
          />
        </TradePanel>
      )}
    </Block>
  );
  // After the horn a passenger came to leave: the exit goes up, to be seen on a phone without scrolling.
  const passengerLeaving = trading?.leaving && wallet !== captain;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{address ? tokenName(address, market.data) : 'Voyage'}</h1>
      {seen && phaseOf(seen.voyage, seen.now) === 'horn' && (
        <p role="alert" className="rounded-box border border-warn p-3 text-warn">
          ▲ The horn has sounded. Boarding is closed, leave before the captain can.
        </p>
      )}
      {isStock(load.data?.voyage.mode, token) && <p className="text-sm text-muted">{STOCK_NOTICE}</p>}
      {/* One column on a phone: the lock and the buttons come before the chart. */}
      <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4 lg:order-2">
          {passengerLeaving ? [boarding, lock, bridge, capacity] : [lock, bridge, capacity, boarding]}
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:order-1">
          {load.data && <PriceChart voyage={seen!.voyage} now={seen!.now} trades={load.data.trades} wallet={wallet} />}
          <Block title="Betrayal test" load={load}>{() => <BetrayalPanel voyage={seen!.voyage} now={seen!.now} />}</Block>
          <Block title="Replay" load={load}>{() => <ReplayPanel voyage={seen!.voyage} />}</Block>
        </div>
      </div>
    </div>
  );
}

function PriceChart({ voyage, now, trades, wallet }: {
  voyage: VoyageView; now: number; trades: VoyageOutput['trades']; wallet?: string;
}) {
  const candles = useLoad(`/api/market/${voyage.mint}/candles?tf=5m`, parseCandles, 15_000);
  const { createdAt, closedAt } = voyage;
  const horn = hornedAt(voyage, now);
  // The marks are set again only when they really change, not on every tick of the timer.
  const key = JSON.stringify([
    { at: createdAt, text: 'Locked' },
    ...(horn ? [{ at: horn, text: 'Horn' }] : []),
    ...(closedAt ? [{ at: closedAt, text: 'Captain left' }] : []),
    ...trades.filter((t) => t.wallet === wallet).map((t) => ({ at: t.at, text: t.side === 'buy' ? 'You bought' : 'You sold' })),
  ]);
  const marks = useMemo(() => JSON.parse(key) as Mark[], [key]);
  return (
    <Block title="Chart" load={candles} isEmpty={(d) => !d.length} empty="The market has no candles for this token yet.">
      {(d) => <Chart candles={d} marks={marks} />}
    </Block>
  );
}
