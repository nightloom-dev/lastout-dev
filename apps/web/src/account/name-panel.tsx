'use client';

import { useState, type FormEvent } from 'react';
import { api } from '../shared/api';
import { Button, ErrorText } from '../shared/ui';
import { useSession } from '../shared/wallet';

/** The public name of a captain. */
export function NamePanel() {
  const { me } = useSession();
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  if (!me) return null;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const handle = String(new FormData(e.currentTarget).get('handle')).toLowerCase();
    setError('');
    api<{ handle: string }>('/api/me', 'PUT', { handle }).then((r) => setSaved(r.handle), (err: Error) => setError(err.message));
  };
  const handle = saved || me.handle;
  return (
    <section aria-label="Captain name">
      <h2 className="head">Captain name</h2>
      <form onSubmit={submit}>
        <label htmlFor="handle">3-20 letters, digits or _</label>
        <input id="handle" name="handle" className="field" defaultValue={me.handle ?? ''} required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" autoComplete="off" />
        <Button type="submit">Save</Button>
      </form>
      {handle && <p><a className="link" href={`/c/@${handle}`}>Your public page</a>{saved && ' is saved.'}</p>}
      {error && <ErrorText>{error}</ErrorText>}
    </section>
  );
}
