'use client';

import type { VoyageView } from '@lastout/core';
import { useState } from 'react';
import { Button, ErrorText } from '../shared/ui';
import { shorten } from '../shared/format';
import { betray, type Betrayal } from './betrayal';

export const account = (address: string) => `https://solscan.io/account/${address}`;

/** `screen` is the voyage the reader is looking at: a result of any other one says so. */
export function BetrayalResult({ result, screen }: { result: Betrayal; screen: string }) {
  return (
    <section aria-label="Simulation result" className="flex min-w-0 flex-col gap-2 self-stretch">
      {result.recorded && <p>Recorded · {new Date(result.at).toUTCString()}</p>}
      {result.voyage !== screen && (
        <p>
          {result.recorded ? 'Recorded on another voyage' : 'Simulated on another active voyage'}, not this one: {shorten(result.voyage)}
        </p>
      )}
      <p className="font-semibold">
        {result.code === 'PassengersAboard' ? '✕ The program refused the captain: PassengersAboard' : `Unexpected answer: ${result.code}`}
      </p>
      <pre className="overflow-x-auto rounded-box border border-line p-2 text-xs">{result.logs.join('\n')}</pre>
      <p className="flex flex-wrap gap-4 text-sm">
        <a className="inline-flex min-h-11 min-w-11 items-center underline" href={account(result.program)} target="_blank" rel="noreferrer">Program on Solscan</a>
        <a className="inline-flex min-h-11 min-w-11 items-center underline" href={account(result.voyage)} target="_blank" rel="noreferrer">Voyage on Solscan</a>
      </p>
    </section>
  );
}

export function BetrayalPanel({ voyage, now }: { voyage: VoyageView; now: number }) {
  const [result, setResult] = useState<Betrayal | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = () => {
    setError('');
    setBusy(true);
    betray(voyage, now)
      .then(setResult)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted">
        What happens if a captain tries to leave early? The network simulates it: no wallet needed, nothing is sent.
      </p>
      <Button onClick={run} disabled={busy}>Simulate Betrayal</Button>
      {busy && <p role="status">Simulating…</p>}
      {error && <ErrorText>{error}</ErrorText>}
      {result === null && <p>No voyage can be simulated right now, and there is no earlier run to show.</p>}
      {result && <BetrayalResult result={result} screen={voyage.pda} />}
    </div>
  );
}
