'use client';

import { useId, useRef, useState } from 'react';
import { api } from '../shared/api';
import { Lines } from '../shared/dazzle/ui/Pier';
import { ErrorText } from '../shared/ui';
import type { CardRow } from './view';

const TYPES = {
  online: { name: 'Online', rows: [['Ready', 'at once'], ['Phone number', 'not needed'], ['Top-ups', 'from $5'], ['Apple Pay, Google Pay', 'no']] },
  standard: {
    name: 'Standard',
    rows: [['Ready', 'minutes after the first top-up'], ['Phone number', 'needed'], ['Top-ups', '$10 first, then from $9'], ['Apple Pay, Google Pay', 'yes']],
  },
} satisfies Record<string, { name: string; rows: [string, string][] }>;

/** An order of a new card. The choice and the button can stand apart: on a phone the button lies under the thumb. */
export function useIssue(mode: CardRow['mode'], done: () => Promise<void>) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<CardRow['type']>('online');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [badPhone, setBadPhone] = useState(false);

  const submit = async () => {
    const compact = phone.replace(/[\s()-]/g, '');
    // Three refused numbers stop new cards for everyone, so a wrong one is caught here.
    const bad = type === 'standard' && !/^\+[1-9]\d{7,14}$/.test(compact);
    setBadPhone(bad);
    // The words about the mistake push the field down, so it is brought into sight once they are there.
    if (bad) requestAnimationFrame(() => { field.current?.focus(); field.current?.scrollIntoView({ block: 'nearest' }); });
    if (busy || bad) return;
    setBusy(true);
    setError('');
    await api(`/api/cards${mode === 'live' ? '?mode=live' : ''}`, 'POST', type === 'online' ? { type } : { type, phone: compact })
      .then(done, (e: Error) => setError(e.message));
    setBusy(false);
  };
  return { id, mode, field, type, setType, phone, setPhone, busy, error, badPhone, submit };
}
export type Order = ReturnType<typeof useIssue>;

export function IssueForm({ order: o }: { order: Order }) {
  const phoneError = `${o.id}-phone`;
  return (
    <form id={o.id} className="vc-form" onSubmit={(e) => { e.preventDefault(); void o.submit(); }}>
      <fieldset>
        <legend className="visually-hidden">Type of the virtual card</legend>
        <div className="vc-kinds">
          {(['online', 'standard'] as const).map((t) => (
            <label key={t}>
              <input type="radio" name={`type-${o.mode}`} checked={o.type === t} onChange={() => o.setType(t)} />
              {TYPES[t].name}
            </label>
          ))}
        </div>
      </fieldset>
      <Lines rows={TYPES[o.type].rows} />
      {o.type === 'standard' && (
        <label className="vc-phone">
          Mobile number
          {o.badPhone && <span id={phoneError} role="alert" className="refusal">Use the international format: +14155550123.</span>}
          <input ref={o.field} className="field" type="tel" autoComplete="tel" placeholder="+14155550123" value={o.phone} onChange={(e) => o.setPhone(e.target.value)}
            aria-invalid={o.badPhone} aria-describedby={o.badPhone ? phoneError : undefined} />
        </label>
      )}
    </form>
  );
}

export function IssueButton({ order: o }: { order: Order }) {
  return (
    <>
      <button type="submit" form={o.id} className="slab go calm-go" aria-disabled={o.busy}>{o.busy ? 'Issuing…' : `Issue a ${o.mode === 'live' ? '' : 'sandbox '}virtual card`}</button>
      {o.error && <ErrorText>{o.error}</ErrorText>}
    </>
  );
}
