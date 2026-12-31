'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../shared/api';
import { shorten } from '../shared/format';
import { Button, ErrorText, Panel } from '../shared/ui';
import type { ScanResult } from './analyze';
import type { ScanView } from './index';

const ASK_MS = 2_000;
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function ScanScreen({ wallet }: { wallet?: string }) {
  const router = useRouter();
  const [input, setInput] = useState(wallet ?? '');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (input.trim()) router.push(`/scan/${encodeURIComponent(input.trim())}`);
  };
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Who Rugged You?</h1>
      <p className="text-muted">See how fast a wallet leaves its positions, from its last 200 transactions.</p>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          Solana wallet
          <input value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" spellCheck={false}
            className="rounded-box border border-line bg-panel px-3 py-2 font-mono" />
        </label>
        <Button type="submit">Scan</Button>
      </form>
      {wallet && (ADDRESS.test(wallet) ? <Scan key={wallet} wallet={wallet} /> : <ErrorText>This is not a Solana address. Check that it was copied in full.</ErrorText>)}
    </div>
  );
}

function Scan({ wallet }: { wallet: string }) {
  const [scan, setScan] = useState<ScanView>();
  const [error, setError] = useState('');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const show = (next: ScanView) => {
      if (left) return;
      setScan(next);
      if (next.status === 'pending') timer = setTimeout(() => api<ScanView>(`/api/scan/${wallet}`).then(show, fail), ASK_MS);
    };
    const fail = (e: Error) => { if (!left) setError(e.message); };
    api<ScanView>('/api/scan', 'POST', { wallet }).then(show, fail);
    return () => { left = true; clearTimeout(timer); };
  }, [wallet]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!scan || scan.status === 'pending') return <p role="status">Reading the chain… this can take a minute.</p>;
  if (!scan.result) return <ErrorText>The scan did not finish. Press Scan to try again in a moment.</ErrorText>;
  return <Result wallet={wallet} at={scan.at} r={scan.result} />;
}

const duration = (secs: number) => (secs < 60 ? `${Math.round(secs)} s` : secs < 3600 ? `${Math.round(secs / 60)} min`
  : secs < 86_400 ? `${(secs / 3600).toFixed(1)} h` : `${(secs / 86_400).toFixed(1)} days`);

function Result({ wallet, at, r }: { wallet: string; at: string; r: ScanResult }) {
  const title = `Estimate for ${shorten(wallet)}`;
  if (!r.trades) {
    return <Panel title={title}><p>No trades in the recent transactions of this wallet, so there is nothing to estimate.</p></Panel>;
  }
  const rows = [
    ['Median time in a position', r.medianHoldSecs === null ? 'no closed positions' : duration(r.medianHoldSecs)],
    ['Closed within 5 minutes', r.closedWithin5MinPercent === null ? 'no closed positions' : `${r.closedWithin5MinPercent}% of ${r.closed}`],
    ['Price lower 2 minutes after the exit', r.compared ? `${r.fellAfterExit} of ${r.compared} exits` : 'no price data'],
    ['Median change 2 minutes after the exit', r.medianChangePercent === null ? 'no price data' : `${r.medianChangePercent > 0 ? '+' : ''}${r.medianChangePercent}%`],
  ];
  return (
    <Panel title={title}>
      <dl className="flex flex-col gap-2">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-4"><dt className="text-muted">{name}</dt><dd className="text-right font-semibold">{value}</dd></div>
        ))}
      </dl>
      <p className="mt-4 text-muted">
        An estimate from {r.trades} trades in {r.transactions} transactions, made {at.slice(0, 16).replace('T', ' ')} UTC.
        {r.withoutCandles > 0 && ` ${r.withoutCandles} exits have no price data and are not compared.`} It says nothing about intentions.
      </p>
      <p className="mt-4">On a voyage the captain cannot leave before the crew is warned. <Link className="underline" href="/launch">Launch a voyage</Link></p>
    </Panel>
  );
}
