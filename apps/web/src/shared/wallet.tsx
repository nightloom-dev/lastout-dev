'use client';

import type { noncePurpose } from '@lastout/core';
import { useWallet, WalletProvider } from '@solana/wallet-adapter-react';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { z } from 'zod';
import { api } from './api';
import { Button, ErrorText } from './ui';

interface Me { wallet: string; handle: string | null; liveCardAllowed: boolean; telegramLinked: boolean }
interface Session {
  /** Undefined while loading, null for a guest. */
  me: Me | null | undefined;
  /** Asks the wallet for a one-time signature: the server checks it once and only for this purpose. */
  prove: (purpose: z.infer<typeof noncePurpose>) => Promise<{ wallet: string; nonce: string; signature: string }>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}
const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs WalletRoot above it');
  return session;
}

/** Wallets that follow the wallet standard (Phantom, Solflare, Backpack) are found by the provider itself. */
export function WalletRoot({ children }: { children: ReactNode }) {
  return <WalletProvider wallets={[]} autoConnect><SessionRoot>{children}</SessionRoot></WalletProvider>;
}

function SessionRoot({ children }: { children: ReactNode }) {
  const { publicKey, signMessage } = useWallet();
  const [me, setMe] = useState<Me | null>();
  const load = useCallback(() => api<Me>('/api/me').then(setMe, () => setMe(null)), []);
  useEffect(() => void load(), [load]);

  const prove: Session['prove'] = async (purpose) => {
    if (!publicKey || !signMessage) throw new Error('Connect a wallet that can sign messages.');
    const wallet = publicKey.toBase58();
    const { nonce, message } = await api<{ nonce: string; message: string }>('/api/auth/nonce', 'POST', { wallet, purpose });
    const signature = await signMessage(new TextEncoder().encode(message));
    return { wallet, nonce, signature: btoa(String.fromCharCode(...signature)) };
  };
  const signIn = async () => {
    await api('/api/auth/verify', 'POST', await prove('login'));
    await load();
  };
  const signOut = async () => {
    await api('/api/auth/logout', 'POST');
    setMe(null);
  };
  return <SessionContext value={{ me, prove, signIn, signOut }}>{children}</SessionContext>;
}

/** Choose a wallet, then sign in with a message. Shown to a guest where a page needs a wallet. */
export function SignIn() {
  const { wallets, select, publicKey, connecting } = useWallet();
  const { signIn } = useSession();
  const [error, setError] = useState('');
  const run = () => {
    setError('');
    signIn().catch((e: Error) => setError(e.message || 'The wallet did not sign the message.'));
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-muted">Signing in is a message, not a transaction. It costs nothing.</p>
      {publicKey ? <Button onClick={run}>Sign in</Button>
        : wallets.length ? wallets.map(({ adapter }) => (
          <Button key={adapter.name} disabled={connecting} onClick={() => select(adapter.name)}>Connect {adapter.name}</Button>
        )) : <p>No Solana wallet found. Install Phantom, Solflare or Backpack, or open this page inside the wallet.</p>}
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}
