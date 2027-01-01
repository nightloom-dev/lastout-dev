'use client';

import type { VoyageView } from '@lastout/core';
import { useEffect, useRef, useState } from 'react';
import { Receipt } from './betrayal-panel';
import { loadReplay, playReplay, type Step } from './replay';
import { PHASE_LABEL } from './view';

interface Recording {
  /** Undefined until it has been read; null when no voyage of the team has finished. */
  steps?: Step[] | null;
  busy: boolean;
  error: string;
}

export const REPLAY_NOTE = 'A finished voyage of our own team, played again from what the chain recorded.';
const NOTHING: Recording = { busy: false, error: '' };

export function useReplay() {
  const [state, setState] = useState(NOTHING);
  const [shown, setShown] = useState(0);
  // Closed while it was being read: what comes then is not wanted any more.
  const turn = useRef(0);
  const { steps, busy } = state;
  useEffect(() => (steps ? playReplay(steps.length, setShown) : undefined), [steps]);
  const run = (voyage: VoyageView) => {
    if (busy) return;
    const mine = ++turn.current;
    const end = (part: Partial<Recording>) => mine === turn.current && setState({ ...NOTHING, ...part });
    setShown(0);
    setState({ busy: true, error: '' });
    loadReplay(voyage).then((read) => end({ steps: read }), (e: Error) => end({ error: e.message }));
  };
  const close = () => {
    turn.current++;
    setState(NOTHING);
  };
  return { ...state, shown, run, close };
}

/** The horn of a finished voyage, one recorded step after another. */
export function ReplayLog({ steps, busy, error, shown, onClose, onAgain }: Recording & { shown: number; onClose: () => void; onAgain: () => void }) {
  const list = useRef<HTMLOListElement>(null);
  // A long voyage is longer than the plate: the newest step stays in sight.
  useEffect(() => {
    const plate = list.current?.parentElement;
    if (plate) plate.scrollTop = plate.scrollHeight;
  }, [shown]);
  if (busy) return <p role="status" className="asking">Loading…</p>;
  if (!error && steps === undefined) return null;
  return (
    <Receipt tone="log" onClose={onClose} onAgain={onAgain}>
      {error && <p role="alert">⚠ {error}</p>}
      {steps === null && <p>No voyage of our team has finished yet.</p>}
      {steps && (
        <>
          <p className="head">Recorded</p>
          <p className="small">{REPLAY_NOTE}</p>
          <ol ref={list} aria-label="Replay" aria-live="polite" className="steps">
            {steps.slice(0, shown).map((s, i) => (
              <li key={i} data-phase={s.phase ?? undefined}>
                <span className="small">{new Date(s.at).toLocaleString('en-US')} · {s.phase ? PHASE_LABEL[s.phase] : 'Before the lock'}</span>
                <b>{s.text}</b>
              </li>
            ))}
          </ol>
        </>
      )}
    </Receipt>
  );
}
