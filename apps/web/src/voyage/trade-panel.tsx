'use client';

import { MIN_BOARDING, type TradeQuote, type TradeView, type VoyageView } from '@lastout/core';
import { useWallet } from '@solana/wallet-adapter-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Lines } from '../shared/dazzle/ui/Pier';
import { usd } from '../shared/format';
import { Button, ErrorText } from '../shared/ui';
import { readHoldings, tokens, type Holdings, type Mint } from './chain';
import {
  buildTrade, exitSale, prepareExit, quoteTrade, sendTrade, toMicroUsdc, type Order, type Ready,
} from './trade';

/** Dollars offered at a press. Any other amount is typed. */
const PRESETS = ['1', '5', '25', '100'];

interface Props {
  voyage: VoyageView;
  mint: Mint;
  holdings?: Holdings;
  /** The server and the chain agree that the phase is active and there is room. */
  open: boolean;
  /** What speaks against boarding though it is open, to go on the same line. */
  doubt?: string;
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

export function TradePanel({ voyage, mint, holdings, open, doubt = '', leaving, unlock, trades, changed, children }: Props) {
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
  const captain = wallet === voyage.captain;
  const aboard = !captain && BigInt(held ?? 0) > 0n;
  // Whoever has a seat, or hears the horn, finds the way out first. Everyone else finds the way in.
  const exitFirst = leaving || aboard;
  const last = mine.reduce<TradeView | undefined>((a, t) => (!a || t.at > a.at ? t : a), undefined);
  const refused = error && <ErrorText>{error}</ErrorText>;
  // Never closed by the phase: a passenger can always leave.
  const exit = (look: string) => <Button className={look} onClick={evacuate} disabled={!signer || busy.sell}>Evacuate</Button>;

  return (
    <div>
      {leaving && <p className="unlock">{unlock}</p>}
      {!captain && held === '0' && last?.side === 'sell' && (
        <p className="landed-note">You are off this ship. Your last sale brought {usd(last.usdcAmount)}.</p>
      )}
      {exitFirst && (
        <div className="ride">
          {exit(`go${aboard ? ' yours' : ''}${leaving ? ' exit-word' : ''}`)}
          {refused}
          <p className="aside-note">Sells all you hold of this token for USDC. You can do it at any moment, horn or no horn.</p>
        </div>
      )}
      {!signer && <p className="small needs-wallet">Connect a wallet that can sign transactions to board or leave.</p>}
      <div className="choice amounts" role="group" aria-label="How much to board with">
        {PRESETS.map((n) => (
          <button key={n} type="button" aria-pressed={amount === n} onClick={() => setAmount(n)}>${n}</button>
        ))}
        <label className="own">
          <span className="sr-only">Amount, USDC</span>
          <span aria-hidden="true">$</span>
          <input className="field" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
      </div>
      <Button
        className={exitFirst || captain ? 'again pale' : 'go'} onClick={board}
        disabled={!signer || !open || busy.buy || usdc === null || usdc < MIN_BOARDING || held === undefined}
      >
        Board
      </Button>
      {!exitFirst && refused}
      <p className="small gate">{open ? `✓ Boarding is open${doubt}` : '✕ Boarding is closed'}</p>
      {quote && <p className="small adding">You get about {tokens(quote.amountOut, mint)}, at least {tokens(quote.minAmountOut, mint)}. The tokens stay on your wallet.</p>}
      <Lines rows={[
        ['Your balance', <span data-testid="your-balance">{held === undefined ? '–' : tokens(held, mint)}</span>],
        ...(holdings?.rent === undefined ? [] : [['Token account, extra once', `${(holdings.rent / 1e9).toFixed(5)} SOL`] as [string, string]]),
      ]} />
      {!exitFirst && <div className="go-more">{exit('pale')}</div>}
      {children}
      {mine.length + pending.length > 0 && (
        <ul aria-label="Your trades" className="small log">
          {mine.map((t) => (
            <li key={t.signature}>
              {t.side === 'buy' ? 'Bought' : 'Sold'} {tokens(t.tokenAmount, mint)} for {usd(t.usdcAmount)} · ✓ Confirmed
            </li>
          ))}
          {pending.map((s) => <li key={s.signature} className="adding">{s.side === 'buy' ? 'Buy' : 'Sale'} sent · waiting for the chain</li>)}
        </ul>
      )}
    </div>
  );
}
