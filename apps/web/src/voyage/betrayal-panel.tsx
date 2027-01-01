'use client';

import type { VoyageView } from '@lastout/core';
import { useEffect, useState, type ReactNode } from 'react';
import { useOpened, useStill } from '../shared/dazzle/ui/hooks';
import { Wall } from '../shared/dazzle/ui/Wall';
import { shorten } from '../shared/format';
import { betray, type Betrayal } from './betrayal';

export const account = (address: string) => `https://solscan.io/account/${address}`;

/** The captain pulls, the hull shuts, the word leaves by its stripes, and what the program said is told. */
export type Act = 'none' | 'asking' | 'pulling' | 'shut' | 'closing' | 'told';

/**
 * What follows each act, and after how long, ms. The stage says itself when the hull has shut, a second after the pull. The
 * time here is for the case when it never does, because another move has taken the stage.
 */
const THEN: Partial<Record<Act, [next: Act, ms: number]>> = { pulling: ['shut', 1600], shut: ['closing', 1700], closing: ['told', 520] };

/** Waits out one act and shows the next one. Returns a way to stop. */
export function follow(act: Act, show: (next: Act) => void): () => void {
  const then = THEN[act];
  if (!then) return () => {};
  const timer = setTimeout(() => show(then[0]), then[1]);
  return () => clearTimeout(timer);
}

/** The word is a picture of one answer only. Anything else the network says is told at once. */
export const actFor = (result: Betrayal | null, calm: boolean): Act => (result?.code === 'PassengersAboard' && !calm ? 'pulling' : 'told');

/**
 * The horn and the dawn clear the page of a demonstration. In the render and not in an effect: the plate moves to another
 * place at night, and a new one would take the focus and scroll the clock away before an effect could close it.
 */
export function useCleared(calm: boolean, clear: () => void) {
  const [was, setWas] = useState(calm);
  if (was === calm) return;
  setWas(calm);
  clear();
}

/**
 * Asks the network and plays its answer. `calm`: the night is here or on its way, and nothing may cover the page then.
 * `refuse` moves the ship and calls back once the hull has shut.
 */
export function useBetrayal(calm: boolean, refuse: (slam: () => void) => void) {
  const [act, setAct] = useState<Act>('none');
  /** Null when there is no voyage to try it on and no earlier run. */
  const [result, setResult] = useState<Betrayal | null>(null);
  const [error, setError] = useState('');
  // The answer comes later than the press, and by then the horn may have cleared the page.
  const [answer, setAnswer] = useState<{ result: Betrayal | null; error: string }>();
  useEffect(() => follow(act, setAct), [act]);
  useCleared(calm, () => setAct('none'));
  useEffect(() => {
    if (!answer) return;
    setAnswer(undefined);
    if (act !== 'asking') return;
    setResult(answer.result);
    setError(answer.error);
    const next = actFor(answer.result, calm);
    setAct(next);
    if (next === 'pulling') refuse(() => setAct((now) => (now === 'pulling' ? 'shut' : now)));
  }, [answer, act, calm, refuse]);
  const busy = act !== 'none' && act !== 'told';
  const run = (voyage: VoyageView | undefined, now: number) => {
    if (busy) return;
    setAct('asking');
    betray(voyage, now).then(
      (said) => setAnswer({ result: said, error: '' }),
      (e: Error) => setAnswer({ result: null, error: e.message }),
    );
  };
  /** The picture was needed for something else: the rest of the act is left out, and what the network said stays. */
  const skip = () => setAct((was) => (was === 'none' || was === 'asking' ? was : 'told'));
  return { act, result, error, busy, run, skip, close: () => setAct('none') };
}

const ABOARD = [
  ['PASSENGERS', 'ABOARD'],
  ['PASSEN', 'GERS', 'ABOARD'],
  ['PASS', 'ENG', 'ERS', 'ABOARD'],
  ['PASS', 'ENG', 'ERS', 'ABO', 'ARD'],
] as const;

/** The name of the refusal over the whole picture. The receipt says it in words. */
export const BetrayalWord = ({ act }: { act: Act }) =>
  act === 'shut' || act === 'closing' ? <Wall className="wall" splits={ABOARD} closing={act === 'closing'} /> : null;

/** `screen` is the voyage the reader is looking at: a result of any other one says so. */
export function BetrayalResult({ result, screen }: { result: Betrayal; screen: string }) {
  return (
    <section aria-label="Simulation result">
      <p className="head">
        {result.code === 'PassengersAboard' ? '✕ The program refused the captain: PassengersAboard' : `Unexpected answer: ${result.code}`}
      </p>
      {result.recorded && <p>Recorded · {new Date(result.at).toUTCString()}</p>}
      {result.voyage !== screen && (
        <p>
          {result.recorded ? 'Recorded on another voyage' : 'Simulated on another active voyage'}, not this one: {shorten(result.voyage)}
        </p>
      )}
      {result.logs.length > 0 && (
        <details>
          <summary>What the network answered</summary>
          <ol className="small">{result.logs.map((line, i) => <li key={i}>{line}</li>)}</ol>
        </details>
      )}
      <p className="small">A simulation: no wallet was needed, nothing was sent.</p>
      <p className="receipt-row small">
        <a className="link" href={account(result.program)} target="_blank" rel="noreferrer">Program on Solscan</a>
        <a className="link" href={account(result.voyage)} target="_blank" rel="noreferrer">Voyage on Solscan</a>
      </p>
    </section>
  );
}

/** A plate that opens over the picture, or under its button at night. */
export function Receipt({ tone, onClose, onAgain, children }: { tone?: 'log'; onClose: () => void; onAgain: () => void; children: ReactNode }) {
  const opened = useOpened(onClose);
  const { ref } = opened;
  const still = useStill();
  // The menu can push the end of the picture behind the sheet, and the plate stands on that end.
  useEffect(() => {
    // In braces: new browsers return a promise here, and React would take it for a cleanup.
    ref.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [ref, still]);
  return (
    <div {...opened} className="receipt" data-tone={tone} role={tone ? 'group' : 'alert'} aria-label={tone && 'Horn Replay'}>
      {children}
      <p className="receipt-row">
        <button type="button" className="slab pale" onClick={onClose}>Close</button>
        <button type="button" className="link" onClick={onAgain}>Try again</button>
      </p>
    </div>
  );
}

/** What came of the press: the answer of the program, a failure, or nothing to try it on. */
export function BetrayalReceipt({ act, result, error, screen, onClose, onAgain }: {
  act: Act; result: Betrayal | null; error: string; screen: string; onClose: () => void; onAgain: () => void;
}) {
  if (act === 'asking') return <p role="status" className="asking">Simulating…</p>;
  // It is there before the word is gone, and comes into sight through its stripes.
  if (act !== 'closing' && act !== 'told') return null;
  return (
    <Receipt onClose={onClose} onAgain={onAgain}>
      {result ? <BetrayalResult result={result} screen={screen} />
        : <p>{error ? `⚠ ${error}` : 'No voyage can be simulated right now, and there is no earlier run to show.'}</p>}
    </Receipt>
  );
}
