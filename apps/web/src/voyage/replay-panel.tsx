'use client';

import type { VoyageView } from '@lastout/core';
import { useEffect, useState } from 'react';
import { Button, ErrorText } from '../shared/ui';
import { loadReplay, playReplay, type Step } from './replay';
import { PHASE_LABEL } from './view';

export function ReplayPanel({ voyage }: { voyage: VoyageView }) {
  const [steps, setSteps] = useState<Step[] | null>();
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => (steps ? playReplay(steps.length, setShown) : undefined), [steps]);
  const run = () => {
    setError('');
    setBusy(true);
    loadReplay(voyage)
      .then(setSteps)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted">A finished voyage of our own team, played again from what the chain recorded.</p>
      <Button onClick={run} disabled={busy}>Horn Replay</Button>
      {busy && <p role="status">Loading…</p>}
      {error && <ErrorText>{error}</ErrorText>}
      {steps === null && <p>No voyage of our team has finished yet.</p>}
      {steps && (
        <ol aria-label="Replay" aria-live="polite" className="flex flex-col gap-1 text-sm">
          {steps.slice(0, shown).map((s, i) => (
            <li key={i}>
              {new Date(s.at).toLocaleString('en-US')} · {s.phase ? PHASE_LABEL[s.phase] : 'Before the lock'} · {s.text}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
