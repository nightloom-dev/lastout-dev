'use client';

import { MIN_BOARDING, type TradeQuote, type TradeView, type VoyageView } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usd } from '../shared/format';
import { Button, ErrorText } from '../shared/ui';
import { readHoldings, tokens, type Holdings, type Mint } from './chain';
import {
  buildTrade, exitSale, prepareExit, quoteTrade, sendTrade, toMicroUsdc, type Order, type Ready,
} from './trade';

interface Props {
  voyage: VoyageView;
  mint: Mint;
  holdings?: Holdings;
  /** The server and the chain agree that the phase is active and there is room. */
  open: boolean;
  /** The horn has sounded, whatever happened after it. */
  leaving: boolean;
  /** The time the captain still has to wait, in words. Shown with Evacuate once the horn has sounded. */
  unlock: string;
  trades: TradeView[];
  changed: () => void;
  /** Another way out, shown next to Evacuate. */
  children?: ReactNode;
}

/** What a purchase of this size gets, asked a moment after the typing stops. */
function useQuote(wallet: string | undefined, mint: string, usdc: bigint | null, open: boolean) {
  const [quote, setQuote] = useState<{ usdc: bigint; value: TradeQuote }>();
  useEffect(() => {
    if (!wallet || !open || usdc === null || usdc < MIN_BOARDING) return;
    let live = true;
    const timer = setTimeout(() => {
      quoteTrade({ side: 'buy', wallet, mint, usdc: String(usdc) }).then(
        (value) => { if (live) setQuote({ usdc, value }); },
        () => {}, // boarding itself reports the failure
      );
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [wallet, mint, usdc, open]);
  return quote && quote.usdc === usdc ? quote.value : undefined;
}

export function TradePanel({ voyage, mint, holdings, open, leaving, unlock, trades, changed, children }: Props) {
  const { publicKey, signTransaction } = useWallet();
  const wallet = publicKey?.toBase58();
  const [amount, setAmount] = useState('1');
  const [busy, setBusy] = useState({ buy: false, sell: false });
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ signature: string; wallet: string; side: 'buy' | 'sell' }[]>([]);
  const ready = useRef<Ready | undefined>(undefined);
  const usdc = toMicroUsdc(amount);
  const quote = useQuote(wallet, voyage.mint, usdc, open);
  const held = holdings?.own;
  const { pda, mint: address } = voyage;

  useEffect(
    () => prepareExit({ leaving, wallet, held, mint: address, pda }, (sale) => { ready.current = sale; }),
    [leaving, wallet, held, address, pda],
  );

  const run = (side: 'buy' | 'sell', prepare: (wallet: string) => Promise<Parameters<typeof sendTrade>>) => {
    if (!wallet) return;
    setError('');
    setBusy((b) => ({ ...b, [side]: true }));
    prepare(wallet)
      .then((args) => sendTrade(...args))
      .then((signature) => setSent((list) => [...list, { signature, wallet, side }]))
      .catch((e: Error) => setError(e.message || 'The trade was not sent.'))
      .finally(() => {
        ready.current = undefined; // a transaction is sent once
        setBusy((b) => ({ ...b, [side]: false }));
        changed();
      });
  };

  const board = () => run('buy', async (w) => {
    const order: Order = { side: 'buy', wallet: w, mint: address, usdc: String(usdc) };
    return [await buildTrade(order, pda), order, signTransaction!];
  });

  const evacuate = () => run('sell', async (w) => {
    const sale = await exitSale(
      ready.current, held,
      () => readHoldings(mint, pda, voyage.captain, w).then((h) => h.own!),
      (all) => buildTrade({ side: 'sell', wallet: w, mint: address, amount: all }, pda),
    );
    return [sale.built, { side: 'sell', wallet: w, mint: address, amount: sale.amount }, signTransaction!];
  });

  const mine = trades.filter((t) => t.wallet === wallet);
  const pending = sent.filter((s) => s.wallet === wallet && !trades.some((t) => t.signature === s.signature));
  const signer = Boolean(wallet && signTransaction);
  // Never closed by the phase: a passenger can always leave.
  const exit = (
    <>
      <Button onClick={evacuate} disabled={!signer || busy.sell}>Evacuate</Button>
      {error && <ErrorText>{error}</ErrorText>}
    </>
  );

  return (
    <div className="flex flex-col items-start gap-3">
      {leaving && (
        <>
          <p className="font-semibold text-warn">{unlock}</p>
          {exit}
        </>
      )}
      {!signer && <p>Connect a wallet that can sign transactions to board or leave.</p>}
      <p>{open ? '✓ Boarding is open' : '✕ Boarding is closed'}</p>
      <label className="flex flex-col gap-1 text-sm">
        Amount, USDC
        <input
          className="rounded-box border border-line bg-page px-3 py-2 text-base" inputMode="decimal"
          value={amount} onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      {quote && <p>You get about {tokens(quote.amountOut, mint)}, at least {tokens(quote.minAmountOut, mint)}. The tokens stay on your wallet.</p>}
      {holdings?.rent !== undefined && (
        <p className="text-sm text-muted">
          First purchase of this token also sets aside {(holdings.rent / 1e9).toFixed(5)} SOL as rent for your token account.
        </p>
      )}
      <Button
        onClick={board}
        disabled={!signer || !open || busy.buy || usdc === null || usdc < MIN_BOARDING || held === undefined}
      >
        Board
      </Button>
      <p>Your balance: <span data-testid="your-balance">{held === undefined ? '–' : tokens(held, mint)}</span></p>
      {!leaving && exit}
      {children}
      {mine.length + pending.length > 0 && (
        <ul aria-label="Your trades" className="flex flex-col gap-1 text-sm">
          {mine.map((t) => (
            <li key={t.signature}>
              {t.side === 'buy' ? 'Bought' : 'Sold'} {tokens(t.tokenAmount, mint)} for {usd(t.usdcAmount)} · ✓ Confirmed
            </li>
          ))}
          {pending.map((s) => <li key={s.signature}>{s.side === 'buy' ? 'Buy' : 'Sale'} sent · waiting for the chain</li>)}
        </ul>
      )}
    </div>
  );
}
