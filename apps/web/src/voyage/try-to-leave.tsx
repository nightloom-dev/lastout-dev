'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useSide } from '../shared/dazzle/ui/hooks';
import { betray, type Betrayal } from './betrayal';
import { account } from './betrayal-panel';

export interface Attempt {
  /** Null when there is no voyage to try it on and no earlier run. */
  result?: Betrayal | null;
  busy: boolean;
  error: string;
}

/** Asks the network what it would answer to a captain who leaves now. `scene` changes with every answer. */
export function useAttempt(now: number) {
  const [attempt, setAttempt] = useState<Attempt>({ busy: false, error: '' });
  const run = () => {
    setAttempt({ busy: true, error: '' });
    betray(undefined, now).then(
      (result) => setAttempt({ result, busy: false, error: '' }),
      (e: Error) => setAttempt({ busy: false, error: e.message }),
    );
  };
  const { result, busy, error } = attempt;
  const scene = busy ? 'busy' : error ? 'failed' : result ? 'told' : result === null ? 'nobody' : '';
  return { ...attempt, scene, run };
}

/** The pier of /how: one try to take the captain's money out, and what the program says to it. */
export function TryToLeave({ attempt: { result, busy, error }, onRun, children }: { attempt: Attempt; onRun: () => void; children: ReactNode }) {
  const side = useSide();
  if (result) {
    const refused = result.code === 'PassengersAboard';
    return (
      <>
        <h2 className="title verdict how-said" tabIndex={-1} data-arrive>{refused ? 'The program said no' : 'Not the answer we expected'}</h2>
        {result.recorded && <p className="why">Recorded · {new Date(result.at).toUTCString()}</p>}
        <div className="refusal how-no" role="alert">
          <p><b>{refused ? 'The program refused the captain: PassengersAboard' : `Unexpected answer: ${result.code}`}</b></p>
          {side && result.logs.length > 0 && <ol>{result.logs.map((line, i) => <li key={i}>{line}</li>)}</ol>}
        </div>
        <p className="why">
          {refused && 'The captain of this voyage tried to leave before the horn. '}It was a simulation on the network: nothing was signed or sent.
        </p>
        <Link className="slab go calm-go" href={`/v/${result.voyage}`}>See the voyage</Link>
        <p className="how-proof">
          <button type="button" className="link" onClick={onRun}>Try again</button>
          <a className="link" href={account(result.program)} target="_blank" rel="noreferrer">Program on Solscan</a>
          <a className="link" href={account(result.voyage)} target="_blank" rel="noreferrer">Voyage on Solscan</a>
        </p>
      </>
    );
  }
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>The captain can’t leave first</h2>
      {error ? <p className="refusal how-no" role="alert">{error}</p> : (
        <p className="why" role="status">
          {busy ? 'Simulating…'
            : result === null ? 'No voyage can be simulated right now, and there is no earlier run to show.'
              : 'Try to break it: take the captain’s money out while a crew is aboard.'}
        </p>
      )}
      <button type="button" className="slab danger go calm-go" disabled={busy} onClick={onRun}>Simulate Betrayal</button>
      {side && children}
      {side && <p className="aside-note">The network simulates it: no wallet needed, nothing is sent.</p>}
    </>
  );
}
