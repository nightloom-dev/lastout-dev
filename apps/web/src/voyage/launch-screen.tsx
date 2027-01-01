'use client';

import { STAKE } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Block } from '../shared/block';
import { usd } from '../shared/format';
import { parseTokens, TOKENS_PATH, type MarketToken } from '../shared/market';
import { Button, ErrorText, Panel } from '../shared/ui';
import { useLoad } from '../shared/use-load';
import {
  dropPending, launch, LAUNCH_LAMPORTS, loadPending, lockPosition, NotBought, type Captain, type Pending,
} from './launch';
import { tokens } from './chain';
import { toMicroUsdc } from './trade';
import { LockLimits, STOCK_NOTICE } from './lock-limits';

const programId = process.env.NEXT_PUBLIC_PROGRAM_ID;

/** All within the limits of the program; every duration is at least twice the longest head start. */
const HEADSTARTS = [[60, '1 minute'], [180, '3 minutes'], [300, '5 minutes'], [600, '10 minutes']] as const;
const DURATIONS = [[1800, '30 minutes'], [14_400, '4 hours'], [86_400, '24 hours'], [604_800, '7 days']] as const;

function TokenPicker({ list, initial, onPick }: { list: MarketToken[]; initial: string; onPick: (token: MarketToken | null) => void }) {
  const [query, setQuery] = useState(initial);
  const [open, setOpen] = useState(false);
  const found = list.filter((t) => t.symbol.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);
  const pick = (token: MarketToken) => {
    setQuery(token.symbol);
    setOpen(false);
    onPick(token);
  };
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        Token
        <input
          role="combobox" aria-expanded={open} aria-controls="launch-tokens" autoComplete="off" value={query}
          className="rounded-box border border-line bg-page px-3 py-2"
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); onPick(null); }}
        />
      </label>
      {open && (
        <ul id="launch-tokens" role="listbox" aria-label="Tokens" className="rounded-box border border-line">
          {found.map((t) => (
            <li
              key={t.mint} role="option" aria-selected={false} tabIndex={0} className="flex cursor-pointer items-center px-3 hover:text-accent"
              onClick={() => pick(t)} onKeyDown={(e) => { if (e.key === 'Enter') pick(t); }}
            >
              {t.symbol}{t.stock && ' · stock'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Choice<T extends number>({ name, options, value, onChange }: {
  name: string; options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span aria-hidden="true">{name}</span>
      {options.map(([secs, label]) => (
        <label key={secs} className="flex items-center gap-1">
          <input type="radio" name={name} checked={value === secs} onChange={() => onChange(secs)} /> {label}
        </label>
      ))}
    </div>
  );
}

/** What a captain sees instead of the form after a launch that was cut between the purchase and the lock. */
export function Unlocked({ pending, busy, missing, onLock, onDiscard }: {
  pending: Pending; busy: boolean; missing: boolean; onLock: () => void; onDiscard: () => void;
}) {
  return (
    <Panel title="Your purchase is not locked yet">
      <div className="flex flex-col items-start gap-3">
        <p>
          The launch stopped after the purchase was sent. Locking takes one signature and buys nothing:
          it moves {tokens(pending.amount, pending)} tokens of {pending.mint} from your wallet into the voyage.
        </p>
        <Button disabled={busy} onClick={onLock}>Lock the position</Button>
        {missing && (
          <>
            <p className="text-muted">Look at your wallet first. Discard this only if the tokens never arrived or you keep them unlocked.</p>
            <Button disabled={busy} onClick={onDiscard}>Discard</Button>
          </>
        )}
        <LockLimits />
      </div>
    </Panel>
  );
}

export function LaunchScreen({ mint }: { mint?: string }) {
  const router = useRouter();
  const { publicKey, signAllTransactions } = useWallet();
  const market = useLoad(TOKENS_PATH, parseTokens, 30_000);
  // Until the captain types or picks, the token is the one the address of the page names, if the market lists it.
  const [picked, setToken] = useState<MarketToken | null>();
  const token = picked !== undefined ? picked : market.data?.find((t) => t.mint === mint) ?? null;
  const [amount, setAmount] = useState('');
  const [headstart, setHeadstart] = useState<(typeof HEADSTARTS)[number][0]>(60);
  const [duration, setDuration] = useState<(typeof DURATIONS)[number][0]>(1800);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    setPending(publicKey ? loadPending(publicKey) : null);
    setError('');
    setMissing(false);
  }, [publicKey]);

  const run = async (task: (captain: Captain) => Promise<string>) => {
    if (!publicKey) return;
    setBusy(true);
    setError('');
    setStep('Checking the wallet…');
    try {
      if (!programId) throw new Error('Launch is not available: the program is not set up.');
      if (!signAllTransactions) throw new Error('This wallet cannot sign two transactions at once. Use another one.');
      const pda = await task({ programId: new PublicKey(programId), wallet: publicKey, sign: signAllTransactions });
      router.push(`/v/${pda}`);
    } catch (e) {
      setError((e as Error).message);
      setMissing(e instanceof NotBought);
      setPending(loadPending(publicKey));
      setStep('');
      setBusy(false);
    }
  };

  const usdc = toMicroUsdc(amount);
  const start = () => run((captain) => launch(
    captain,
    { mint: token!.mint, usdc: usdc!, headstartSecs: headstart, maxDurationSecs: duration },
    (atLeast) => setStep(`Sign both transactions in your wallet. At least ${atLeast} ${token!.symbol} will be locked.`),
  ));

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">Launch Studio</h1>
      {pending ? (
        <Unlocked
          pending={pending} busy={busy} missing={missing}
          onLock={() => void run((captain) => lockPosition(captain, pending))}
          onDiscard={() => { dropPending(publicKey!); setPending(null); setError(''); }}
        />
      ) : (
        <Block title="Your voyage" load={market} isEmpty={(d) => !d.length} empty="The market lists no tokens right now.">
          {(list) => (
            <div className="flex flex-col gap-4">
              <TokenPicker list={list} initial={token?.symbol ?? ''} onPick={setToken} />
              <label className="flex flex-col gap-1">
                Amount, USDC
                <input
                  inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
                  className="rounded-box border border-line bg-page px-3 py-2"
                />
                <span className="text-sm text-muted">From {usd(STAKE.min)} to {usd(STAKE.max)}.</span>
              </label>
              <Choice name="Head start" options={HEADSTARTS} value={headstart} onChange={setHeadstart} />
              <Choice name="Duration" options={DURATIONS} value={duration} onChange={setDuration} />
              <section aria-label="Preview" className="text-sm">
                <p>
                  {token && usdc ? `You buy ${token.symbol} for ${usd(usdc)} and lock it.` : 'Choose a token and an amount.'}
                  {token?.price && usdc ? ` About ${(Number(usdc) / 1e6 / token.price).toLocaleString('en-US')} ${token.symbol} at the current price.` : ''}
                </p>
                {token && <p className="break-all text-muted">Token address: {token.mint}</p>}
                <p className="text-muted">
                  The tokens go to the vault of your voyage; only the program can return them, and only to you. The least amount the
                  market guarantees is locked, the rest stays in your wallet. Keep {Number(LAUNCH_LAMPORTS) / 1e9} SOL for fees and rent.
                </p>
              </section>
              <LockLimits />
              {token?.stock && <p className="text-sm text-muted">{STOCK_NOTICE}</p>}
              {publicKey
                ? <Button disabled={busy || !token || !usdc} onClick={() => void start()}>Launch</Button>
                : <p>Connect a wallet to launch.</p>}
            </div>
          )}
        </Block>
      )}
      {step && <p role="status" className="text-muted">{step}</p>}
      {error && <ErrorText>⚠ {error}</ErrorText>}
    </div>
  );
}
