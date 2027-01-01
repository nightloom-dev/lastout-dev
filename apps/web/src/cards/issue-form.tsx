'use client';

import { useId, useRef, useState } from 'react';
import { api } from '../shared/api';
import { Button, ErrorText } from '../shared/ui';
import type { CardRow } from './view';

const TYPES = {
  online: { name: 'Online', text: 'Pays in online shops. Ready at once, no phone number.' },
  standard: { name: 'Standard', text: 'Also works with Apple Pay and Google Pay. Needs a mobile number and switches on a few minutes after the first top-up of $10.' },
};

/** An order of a new card. The choice and the button can stand apart. */
function useIssue(mode: CardRow['mode'], done: () => Promise<void>) {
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
    if (bad) field.current?.focus();
    if (busy || bad) return;
    setBusy(true);
    setError('');
    await api(`/api/cards${mode === 'live' ? '?mode=live' : ''}`, 'POST', type === 'online' ? { type } : { type, phone: compact })
      .then(done, (e: Error) => setError(e.message));
    setBusy(false);
  };
  return { id, mode, field, type, setType, phone, setPhone, busy, error, badPhone, submit };
}

export function IssueForm({ mode, done }: { mode: CardRow['mode']; done: () => Promise<void> }) {
  const { id, field, type, setType, phone, setPhone, busy, error, badPhone, submit } = useIssue(mode, done);
  const phoneError = `${id}-phone`;
  return (
    <form className="flex flex-col items-start gap-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Type of the virtual card</legend>
        {(['online', 'standard'] as const).map((t) => (
          <label key={t} className="flex items-start gap-2">
            <input type="radio" className="mt-1.5" name={`type-${mode}`} checked={type === t} onChange={() => setType(t)} />
            <span>{TYPES[t].name}<span className="block text-muted">{TYPES[t].text}</span></span>
          </label>
        ))}
      </fieldset>
      {type === 'standard' && (
        <label>
          Mobile number
          <input ref={field} type="tel" autoComplete="tel" placeholder="+14155550123" value={phone} onChange={(e) => setPhone(e.target.value)}
            aria-invalid={badPhone} aria-describedby={badPhone ? phoneError : undefined}
            className="mt-1 block w-full rounded-box border border-line bg-page px-3 py-2" />
          {badPhone && <span id={phoneError} role="alert" className="mt-1 block text-danger">Use the international format: +14155550123.</span>}
        </label>
      )}
      <details>
        <summary>Fees of the card bank</summary>
        <ul className="mt-2 list-disc pl-5 text-muted">
          <li>$0.30 for a payment below $50</li>
          <li>$0.40 for a payment not in US dollars, and 1–2% for a shop abroad</li>
          <li>$0.20 for a 3-D Secure check, $0.10 for a declined payment</li>
          <li>Money on a card cannot be moved back.</li>
        </ul>
      </details>
      <Button type="submit" aria-disabled={busy}>{busy ? 'Issuing…' : `Issue a ${mode === 'live' ? '' : 'sandbox '}virtual card`}</Button>
      {error && <ErrorText>{error}</ErrorText>}
    </form>
  );
}
