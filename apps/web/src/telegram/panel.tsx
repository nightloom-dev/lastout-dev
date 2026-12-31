'use client';

import { useState } from 'react';
import { api } from '../shared/api';
import { Button, ErrorText, Panel } from '../shared/ui';
import { useSession } from '../shared/wallet';

/** Shown to a signed-in user. The link is a plain anchor: a window opened after a request is blocked on phones. */
export function TelegramPanel() {
  const { me } = useSession();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  if (!me) return null;
  const create = () => {
    setError('');
    api<{ url: string }>('/api/telegram/link', 'POST').then((r) => setUrl(r.url), (e: Error) => setError(e.message));
  };
  return (
    <Panel title="Horn alarm in Telegram">
      <div className="flex flex-col items-start gap-3">
        <p>{me.telegramLinked ? 'A chat is linked. A new link replaces it.' : 'Get a message the moment the horn sounds, and payment codes of your virtual card.'}</p>
        {url ? <a className="underline" href={url} target="_blank" rel="noreferrer">Open Telegram and press Start (works once, 10 minutes)</a>
          : <Button onClick={create}>Link Telegram</Button>}
        {error && <ErrorText>{error}</ErrorText>}
      </div>
    </Panel>
  );
}
