'use client';

import { STAKE } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, SystemProgram } from '@solana/web3.js';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Block } from '../shared/block';
import { Counters } from '../shared/counters';
import { CAPTAIN_SHARE } from '../shared/dazzle/money';
import { askWallet } from '../shared/dazzle/ui/dock';
import { Frame } from '../shared/dazzle/ui/Frame';
import { useBeat, useSide } from '../shared/dazzle/ui/hooks';
import { Lines } from '../shared/dazzle/ui/Pier';
import { coins, moment } from '../shared/dazzle/words';
import { usd } from '../shared/format';
import { parseTokens, TOKENS_PATH, type MarketToken } from '../shared/market';
import { linksFor } from '../shared/site-header';
import { Button, ErrorText } from '../shared/ui';
import { useLoad } from '../shared/use-load';
import {
  dropPending, launch, LAUNCH_LAMPORTS, loadPending, lockPosition, NotBought, type Captain, type Pending,
} from './launch';
import { tokens } from './chain';
import { Choice, TimeLine, timesOf, TokenPicker } from './launch-form';
import { toMicroUsdc } from './trade';
import { LockLimits, STOCK_NOTICE } from './lock-limits';
import { paintFor, useSlipway } from './slipway';
import { WalletButton, Wallets } from '../shared/wallet-menu';
import './launch.css';

const programId = process.env.NEXT_PUBLIC_PROGRAM_ID;

/** All within the limits of the program; every duration is at least twice the longest head start. */
const HEADSTARTS = [[60, '1 minute', '1 min'], [180, '3 minutes', '3 min'], [300, '5 minutes', '5 min'], [600, '10 minutes', '10 min']] as const;
const DURATIONS = [[1800, '30 minutes', '30 min'], [14_400, '4 hours', '4 h'], [86_400, '24 hours', '24 h'], [604_800, '7 days', '7 days']] as const;

/** How high the sun stands over the water, in its radii: a long voyage starts early in the day. */
const sunFor = (duration: number) => 0.62 + 0.74 * Math.log(duration / 1800) / Math.log(336);

/** What a captain sees instead of the form after a launch that was cut between the purchase and the lock. */
export function Unlocked({ pending, busy, missing, onLock, onDiscard }: {
  pending: Pending; busy: boolean; missing: boolean; onLock: () => void; onDiscard: () => void;
}) {
  return (
    <section aria-label="Your purchase is not locked yet">
      <h2 className="title verdict" tabIndex={-1} data-arrive>Your purchase is not locked yet</h2>
      <p className="why">
        The launch stopped after the purchase was sent. Locking takes one signature and buys nothing:
        it moves {tokens(pending.amount, pending)} tokens of <span className="break-all">{pending.mint}</span> from your wallet into the voyage.
      </p>
      <Button className="go calm-go" disabled={busy} onClick={onLock}>Lock the position</Button>
      {missing && (
        <div className="by-stripes">
          <p className="aside-note">Look at your wallet first. Discard this only if the tokens never arrived or you keep them unlocked.</p>
          <button type="button" className="link back" disabled={busy} onClick={onDiscard}>Discard</button>
        </div>
      )}
    </section>
  );
}

export function LaunchScreen({ mint }: { mint?: string }) {
  const router = useRouter();
  const path = usePathname();
  const side = useSide();
  const { publicKey, signAllTransactions } = useWallet();
  const market = useLoad(TOKENS_PATH, parseTokens, 30_000);
  // Until the captain types or picks, the token is the one the address of the page names, if the market lists it.
  const [picked, setToken] = useState<MarketToken | null>();
  const token = picked !== undefined ? picked : market.data?.find((t) => t.mint === mint) ?? null;
  const [typed, setTyped] = useState<string>();
  const query = typed ?? token?.symbol ?? '';
  const [amount, setAmount] = useState('');
  const [headstart, setHeadstart] = useState<(typeof HEADSTARTS)[number][0]>(60);
  const [duration, setDuration] = useState<(typeof DURATIONS)[number][0]>(1800);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  // The clock of the server is not the clock of the captain, so the times are there only in the browser.
  const [now, setNow] = useState<number>();
  useBeat(useCallback(() => setNow(Date.now()), []), 10_000);
  useEffect(() => {
    setPending(publicKey ? loadPending(publicKey) : null);
    setError('');
    setMissing(false);
  }, [publicKey]);

  const usdc = toMicroUsdc(amount);
  const slipway = useSlipway((publicKey ?? SystemProgram.programId).toBase58(), paintFor(token !== null || pending !== null, usdc), busy);

  const run = async (task: (captain: Captain) => Promise<string>) => {
    if (!publicKey) return;
    setBusy(true);
    setError('');
    setStep('Checking the wallet…');
    try {
      if (!programId) throw new Error('Launch is not available: the program is not set up.');
      if (!signAllTransactions) throw new Error('This wallet cannot sign two transactions at once. Use another one.');
      const pda = await task({ programId: new PublicKey(programId), wallet: publicKey, sign: signAllTransactions });
      setStep('Locked. Opening your voyage…');
      if (await slipway.launched()) router.push(`/v/${pda}`);
    } catch (e) {
      setError((e as Error).message);
      setMissing(e instanceof NotBought);
      setPending(loadPending(publicKey));
      setStep('');
      setBusy(false);
    }
  };

  const start = () => run((captain) => launch(
    captain,
    { mint: token!.mint, usdc: usdc!, headstartSecs: headstart, maxDurationSecs: duration },
    (atLeast) => setStep(`Sign both transactions in your wallet. At least ${atLeast} ${token!.symbol} will be locked.`),
  ));

  const voyage = (
    <Block plain title="Your voyage" load={market} isEmpty={(d) => !d.length} empty="The market lists no tokens right now.">
      {(list) => (
        <>
          <fieldset className="l-form" disabled={busy}>
            <div>
              <TokenPicker
                list={list} query={query} token={token} lift={!side}
                onType={(text) => { setTyped(text); setToken(null); }}
                onPick={(t) => { setTyped(t.symbol); setToken(t); }}
              />
              {token?.stock && <p className="l-note small by-stripes">{STOCK_NOTICE}</p>}
            </div>
            <div>
              <label>
                <span className="l-label">Amount, USDC</span>
                <input className="field" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
              <p className="l-note small">From {usd(STAKE.min)} to {usd(STAKE.max)}.</p>
            </div>
            <Choice name="Head start" options={HEADSTARTS} value={headstart} onChange={setHeadstart} />
            <Choice name="Duration" options={DURATIONS} value={duration} onChange={setDuration} />
          </fieldset>
          <section aria-label="Preview" className="l-preview">
            <Lines
              rows={[
                ['You buy and lock', token && usdc ? `${usd(usdc)} of ${token.symbol}` : 'nothing yet'],
                ...(token?.price && usdc
                  ? [['At the current price', `about ${coins(Number(usdc) / 1e6 / token.price)} ${token.symbol}`] as [string, string]] : []),
                ['You sign', 'in one window'],
                ['Keep for fees and rent', `${Number(LAUNCH_LAMPORTS) / 1e9} SOL`],
              ]}
            />
            {token && <p className="aside-note break-all">Token address: {token.mint}</p>}
            <p className="aside-note">
              The tokens go to the vault of your voyage; only the program can return them, and only to you. The least amount the
              market guarantees is locked, the rest stays in your wallet.
            </p>
          </section>
        </>
      )}
    </Block>
  );
  const button = publicKey
    ? <Button className="go" disabled={busy || !token || !usdc} onClick={() => void start()}>Launch</Button>
    : <Button className="go" onClick={() => askWallet('to launch')}>Choose a wallet</Button>;
  const wanted = !publicKey ? 'Connect a wallet to launch.' : !token || !usdc ? 'Choose a token and an amount.' : '';
  const answer = (
    <>
      {step && <p role="status" className="l-after small by-stripes">{step}</p>}
      {error && <div className="l-after"><ErrorText>⚠ {error}</ErrorText></div>}
    </>
  );
  const halfway = pending && (
    <Unlocked
      pending={pending} busy={busy} missing={missing}
      onLock={() => void run((captain) => lockPosition(captain, pending))}
      onDiscard={() => { dropPending(publicKey!); setPending(null); setError(''); }}
    />
  );
  const lead = (
    <p className="lead l-lead">
      Lock your own {usdc ? usd(usdc) : 'money'} first. People sail with you because you can’t sell it before them, and you
      earn {CAPTAIN_SHARE * 100}% of our fee on every trade they make.
    </p>
  );
  // At the side everything stands on the pier. On an upright phone the form is a page under the picture, and the pier keeps the button.
  const pier = halfway ? (
    <>{halfway}{answer}{side && <LockLimits />}</>
  ) : side ? (
    <>
      {voyage}
      <LockLimits />
      <div className="l-done">{button}{wanted && <p className="l-after small">{wanted}</p>}{answer}</div>
    </>
  ) : (
    <>
      <p className="l-line">
        {wanted || <><b>{usd(usdc!)} of {token!.symbol}</b>{now && <>, horn at {moment(timesOf(now, headstart, duration).horn, now)} at the latest</>}</>}
      </p>
      {button}
      {answer}
    </>
  );

  return (
    <Frame
      className="launch" links={linksFor(path)} notes={<Counters />} scene={pending ? 'halfway' : 'form'} pier={pier} sails={slipway.sails}
      wallet={(short) => <WalletButton short={short} />} wallets={(what) => <Wallets what={what} />}
    >
      <section ref={slipway.hero} className="slip" aria-label="Your ship" style={{ '--high': sunFor(duration) } as CSSProperties} {...slipway.point}>
        <div className="l-sky" aria-hidden><i ref={slipway.sun} /></div>
        <h1 className="l-title" aria-label="Launch Studio">Launch</h1>
        {side && <div className="l-words">{lead}</div>}
        <div ref={slipway.dock} className="l-boat" aria-hidden />
        {now && !pending && <TimeLine now={now} headstart={headstart} duration={duration} />}
      </section>
      {!side && <div className="band l-page">{lead}{!pending && voyage}<LockLimits /></div>}
    </Frame>
  );
}
