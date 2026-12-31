'use client';

import { useState, type FormEvent } from 'react';
import { api } from '../shared/api';
import { Button, ErrorText, Panel } from '../shared/ui';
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
    <Panel title="Captain name">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
          3-20 letters, digits or _
          <input name="handle" defaultValue={me.handle ?? ''} required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" autoComplete="off"
            className="rounded-box border border-line bg-page px-3 py-2" />
        </label>
        <Button type="submit">Save</Button>
      </form>
      {handle && <p className="mt-2"><a className="underline" href={`/c/@${handle}`}>Your public page</a>{saved && ' is saved.'}</p>}
      {error && <ErrorText>{error}</ErrorText>}
    </Panel>
  );
}
