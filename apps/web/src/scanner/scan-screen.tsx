'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../shared/api';
import { OpenSeaStrip } from '../shared/dazzle/ui/Pictures';
import { shorten } from '../shared/format';
import { SiteFrame } from '../shared/site-frame';
import { Button, ErrorText } from '../shared/ui';
import type { ScanResult } from './analyze';
import type { ScanView } from './index';
import './scan.css';

const ASK_MS = 2_000;
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function ScanScreen({ wallet }: { wallet?: string }) {
  const router = useRouter();
  const [input, setInput] = useState(wallet ?? '');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (input.trim()) router.push(`/scan/${encodeURIComponent(input.trim())}`);
  };
  const pier = (
    <form onSubmit={submit}>
      <h2 className="title verdict">Check a wallet</h2>
      <label htmlFor="wallet">Solana wallet</label>
      <input id="wallet" className="field" value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" spellCheck={false} />
      <Button type="submit" className="go">Scan</Button>
      {!wallet && <p className="small soft">The address is enough. There is nothing to connect and nothing to sign.</p>}
    </form>
  );
  return (
    <SiteFrame className="scan" pierLabel="Check a wallet" pier={pier}>
      <div className="found">
        <h1 className="page-title">Who Rugged You?</h1>
        <p className="lead">See how fast a wallet leaves its positions, from its last 200 transactions.</p>
        {/* A wallet that has locked nothing: its stripes run, and its course cannot be read. */}
        <OpenSeaStrip address={wallet ?? 'scan'} className="found-sea" />
        {wallet && (ADDRESS.test(wallet) ? <Scan key={wallet} wallet={wallet} /> : <ErrorText>This is not a Solana address. Check that it was copied in full.</ErrorText>)}
      </div>
    </SiteFrame>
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
  if (!scan || scan.status === 'pending') return <p role="status" className="lead">Reading the chain… this can take a minute.</p>;
  if (!scan.result) return <ErrorText>The scan did not finish. Press Scan to try again in a moment.</ErrorText>;
  return <Result wallet={wallet} at={scan.at} r={scan.result} />;
}

const duration = (secs: number) => (secs < 60 ? `${Math.round(secs)} s` : secs < 3600 ? `${Math.round(secs / 60)} min`
  : secs < 86_400 ? `${(secs / 3600).toFixed(1)} h` : `${(secs / 86_400).toFixed(1)} days`);

function Result({ wallet, at, r }: { wallet: string; at: string; r: ScanResult }) {
  const title = `Estimate for ${shorten(wallet)}`;
  if (!r.trades) {
    return <Estimate title={title}><p className="lead">No trades in the recent transactions of this wallet, so there is nothing to estimate.</p></Estimate>;
  }
  const rows = [
    ['Median time in a position', r.medianHoldSecs === null ? 'no closed positions' : duration(r.medianHoldSecs)],
    ['Closed within 5 minutes', r.closedWithin5MinPercent === null ? 'no closed positions' : `${r.closedWithin5MinPercent}% of ${r.closed}`],
    ['Price lower 2 minutes after the exit', r.compared ? `${r.fellAfterExit} of ${r.compared} exits` : 'no price data'],
    ['Median change 2 minutes after the exit', r.medianChangePercent === null ? 'no price data' : `${r.medianChangePercent > 0 ? '+' : ''}${r.medianChangePercent}%`],
  ];
  return (
    <Estimate title={title}>
      <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <p>
        An estimate from {r.trades} trades in {r.transactions} transactions, made {at.slice(0, 16).replace('T', ' ')} UTC.
        {r.withoutCandles > 0 && ` ${r.withoutCandles} exits have no price data and are not compared.`} It says nothing about intentions.
      </p>
      <p>On a voyage the captain cannot leave before the crew is warned. <Link className="link" href="/launch">Launch a voyage</Link></p>
    </Estimate>
  );
}

const Estimate = ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}><h2 className="head">{title}</h2>{children}</section>;
