'use client';

import { MAX_IMPACT_BPS, WARN_IMPACT_BPS, type VoyageOutput, type VoyagePhase, type VoyageView } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Block } from '../shared/block';
import { Counters } from '../shared/counters';
import { Frame } from '../shared/dazzle/ui/Frame';
import type { Gate } from '../shared/dazzle/verdict';
import { BetrayalReceipt, BetrayalWord, useBetrayal } from './betrayal-panel';
import { CaptainPanel } from './captain-panel';
import { CardExit } from './card-exit-panel';
import { parseTokens, TOKENS_PATH } from '../shared/market';
import { linksFor } from '../shared/site-header';
import { useLoad, type Load } from '../shared/use-load';
import { Chart, parseCandles, type Candle, type Mark } from './chart';
import { gainOf, gateAt, Heading, Verdict } from './heading';
import { readHoldings, readMint, tokens, type Holdings, type Mint } from './chain';
import { afterHorn, useChainNow, watchVoyage } from './live';
import { isStock, LockLimits, STOCK_NOTICE } from './lock-limits';
import { NightCrew, NightHead, useTabClock } from './night';
import { Boat, Plates, usePicture } from './picture';
import { REPLAY_NOTE, ReplayLog, useReplay } from './replay-panel';
import { crewOf, hornCall, lockEnd, sceneOf } from './scene';
import { TradePanel } from './trade-panel';
import { Button } from '../shared/ui';
import { WalletButton, Wallets } from '../shared/wallet-menu';
import './voyage.css';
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

/** The verdict above the button can be against boarding while the server still takes passengers: then the button says so too. */
const DOUBT: Partial<Record<Gate, string>> = { soon: ', but the horn is close', unknown: ', but the way out is not measured yet' };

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
  const candles = useLoad(address ? `/api/market/${address}/candles?tf=5m` : null, parseCandles, 15_000);
  const price = candles.data?.at(-1)?.c ?? token?.price ?? undefined;
  const gain = seen ? gainOf(seen.voyage, price) : null;
  const kind = isStock(load.data?.voyage.mode, token) ? 'stock' : 'token';
  const phase = seen && phaseOf(seen.voyage, seen.now);
  const horned = phase === 'horn' || phase === 'unlocked';
  const name = address ? tokenName(address, market.data) : 'Voyage';
  const trading = seen && tradeState(seen.voyage, seen.now);

  // The scene changes with the data and with the horn, not with every tick of the clock.
  const soundedAt = seen && hornedAt(seen.voyage, seen.now);
  const data = load.data;
  const mint = chain.mint;
  const scene = useMemo(
    () => data && sceneOf({
      voyage: { ...data.voyage, hornAt: soundedAt ?? null }, trades: data.trades, candles: candles.data ?? [], wallet, mint,
      now: soundedAt ? Date.parse(soundedAt) : 0,
    }),
    [data, soundedAt, candles.data, wallet, mint],
  );
  const crew = scene && crewOf(scene, data!.trades, mint);
  const skew = data?.skew ?? 0;
  const chainNow = useCallback(() => Date.now() + skew, [skew]);
  const picture = usePicture(scene, horned, wallet ?? null, chainNow);
  const { night } = picture;
  const left = seen && horned ? lockEnd(seen.voyage) - seen.now : undefined;
  useTabClock(name, left);

  // Two proofs that the rule holds. One is open at a time.
  const calm = night || picture.turning;
  const betrayal = useBetrayal(calm, picture.refuse);
  const replay = useReplay(calm);
  const busy = betrayal.busy || replay.busy;
  const tryBetrayal = () => {
    if (busy) return;
    replay.close();
    // The word needs the picture in full, and a menu of two lines pushes it down.
    if (!night) picture.hero.current?.scrollIntoView();
    betrayal.run(seen!.voyage, seen!.now);
  };
  const playHorn = () => {
    if (busy) return;
    betrayal.close();
    replay.run(seen!.voyage);
  };
  // Not `disabled`: the focus would be lost with the press, and it comes back here when the plate is closed.
  const betrayalButton = <Button className="danger" aria-disabled={busy} onClick={tryBetrayal}>Simulate Betrayal</Button>;
  const replayButton = <Button className="pale" aria-disabled={busy} onClick={playHorn}>Horn Replay</Button>;
  const receipt = seen && <BetrayalReceipt {...betrayal} screen={seen.voyage.pda} onClose={betrayal.close} onAgain={tryBetrayal} />;
  const log = <ReplayLog {...replay} onClose={replay.close} onAgain={playHorn} />;
  const proofs = seen && !night && <div className="proofs">{betrayalButton}{replayButton}</div>;

  const lock = (
    <Block title="Lock" load={load}>
      {() => <Lock voyage={seen!.voyage} now={seen!.now} mint={chain.mint} holdings={chain.holdings} />}
    </Block>
  );
  const bridge = chain.mint && seen && wallet === seen.voyage.captain && (
    <Block title="Captain" load={load}>
      {() => (
        <CaptainPanel
          key={`${seen.voyage.pda} ${wallet}`} voyage={seen.voyage} phase={phaseOf(seen.voyage, seen.now)}
          mint={chain.mint!} holdings={chain.holdings} changed={() => { reload(); chain.reread(); }}
        />
      )}
    </Block>
  );
  const capacity = <Block title="Capacity" load={load}>{({ voyage }) => <p>{capacityText(voyage.impactBps)}</p>}</Block>;
  const boarding = (
    <Block title="Board or leave" load={{ ...load, data: chain.mint && load.data, error: load.error || chain.error, retry: () => { reload(); chain.reread(); } }}>
      {({ trades }) => (
        <TradePanel
          voyage={seen!.voyage} mint={chain.mint!} holdings={chain.holdings} trades={trades}
          {...trading!} doubt={DOUBT[gateAt(seen!.voyage, seen!.now).gate]} unlock={countdown(seen!.voyage, seen!.now)}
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
  const aboard = BigInt(chain.holdings?.own ?? 0) > 0n;
  const part = wallet && wallet === captain ? 'captain' : aboard ? 'aboard' : crew?.exits.some((e) => e.wallet === wallet) ? 'ashore' : 'guest';
  const label = `The ship of ${name}${phase === 'closed' ? ', without its paint' : ''}`;

  return (
    <Frame
      className="voyage" links={linksFor('/v')} notes={<Counters />} night={night} spreading={picture.turning} sails={picture.sails}
      tone={!night && !horned ? 'day' : aboard && wallet !== captain ? 'yours' : 'night'} scene={phase}
      wallet={(short) => <WalletButton short={short} />} wallets={(what) => <Wallets what={what} />}
      pier={(
        <>
          {seen && <Verdict voyage={seen.voyage} now={seen.now} gain={gain} kind={kind} />}
          {bridge}
          {boarding}
        </>
      )}
    >
      <div ref={picture.hero} className="hero" data-night={night || undefined} data-turning={picture.turning ? (horned ? 'night' : 'day') : undefined} {...picture.point}>
        {seen && <canvas ref={picture.wake} className="wake" aria-hidden="true" />}
        {seen && <Boat dock={picture.boat} sails={picture.sails} label={label} />}
        <div ref={picture.words} className={night ? 'words night-words' : 'words'}>
          {night && seen
            ? <NightHead voyage={seen.voyage} phase={phase!} part={part} now={chainNow} />
            : <Heading name={name} symbol={Boolean(token) || !address} price={price} gain={gain} kind={kind} token={token} />}
          {/* One element from the horn on: it is announced at once, and seen when the night is there. */}
          {phase === 'horn' && (
            <p role="alert" className={night ? 'lead' : 'visually-hidden'}>▲ The horn has sounded. Boarding is closed, leave before the captain can.</p>
          )}
          {night && seen && crew && <NightCrew voyage={seen.voyage} phase={phase!} crew={crew} name={name} me={wallet} />}
          {kind === 'stock' && <p className="small">{STOCK_NOTICE}</p>}
          {picture.side && proofs}
        </div>
        {!picture.side && proofs}
        {scene && !night && <Plates now={price} paid={scene.paid} side={picture.side} />}
        <p role="status" className="visually-hidden">{seen && left !== undefined && hornCall(name, seen.voyage.headstartSecs, left)}</p>
        {!night && <>{receipt}{log}<BetrayalWord act={betrayal.act} /></>}
      </div>
      {data && (
        <div className="wide-chart">
          <PriceChart voyage={seen!.voyage} now={seen!.now} trades={data.trades} wallet={wallet} candles={candles} night={night} />
        </div>
      )}
      <div className="below">
        <div>{lock}{night && capacity}</div>
        <div>
          {/* At night the picture belongs to the clock, so the proofs wait down here. */}
          {!night ? capacity : (
            <>
              <Block title="Betrayal test" load={load}>
                {() => (
                  <div className="proof">
                    <p className="small">What happens if a captain tries to leave early? The network simulates it: no wallet needed, nothing is sent.</p>
                    {betrayalButton}
                    {receipt}
                  </div>
                )}
              </Block>
              <Block title="Replay" load={load}>
                {() => (
                  <div className="proof">
                    {replay.steps ? null : <p className="small">{REPLAY_NOTE}</p>}
                    {replayButton}
                    {log}
                  </div>
                )}
              </Block>
            </>
          )}
        </div>
      </div>
    </Frame>
  );
}

function PriceChart({ voyage, now, trades, wallet, candles, night }: {
  voyage: VoyageView; now: number; trades: VoyageOutput['trades']; wallet?: string; candles: Load<Candle[]>; night: boolean;
}) {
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
      {(d) => <Chart candles={d} marks={marks} paid={Number(voyage.entryPrice) || undefined} night={night} />}
    </Block>
  );
}
