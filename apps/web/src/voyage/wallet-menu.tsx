'use client';

import { useWallet } from '@solana/wallet-adapter-react';
import { useState } from 'react';
import { shorten } from '../shared/format';
import { Button } from '../shared/ui';
import { SignIn, useSession } from '../shared/wallet';
import { PhantomLink } from './phantom-link';

/** Connecting asks the wallet for nothing; signing in is a separate step the user chooses. */
export function WalletMenu() {
  const { wallets, select, publicKey, connecting, disconnect } = useWallet();
  const { me, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const label = publicKey ? `Wallet ${shorten(publicKey.toBase58())}` : 'Connect wallet';
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <PhantomLink />
        <Button aria-expanded={open} disabled={connecting} onClick={() => setOpen(!open)}>{label}</Button>
      </div>
      {open && (
        <div className="flex flex-col items-end gap-2 rounded-box border border-line bg-panel p-3">
          {!publicKey && wallets.map(({ adapter }) => (
            <Button key={adapter.name} onClick={() => { select(adapter.name); setOpen(false); }}>{adapter.name}</Button>
          ))}
          {!publicKey && !wallets.length && <p>No Solana wallet found. Install Phantom, Solflare or Backpack.</p>}
          {publicKey && (me ? <Button onClick={() => void signOut()}>Sign out</Button> : <SignIn />)}
          {publicKey && <Button onClick={() => void disconnect()}>Disconnect</Button>}
        </div>
      )}
    </div>
  );
}
