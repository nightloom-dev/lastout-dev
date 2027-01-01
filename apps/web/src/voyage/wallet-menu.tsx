'use client';

import { useWallet, type Wallet } from '@solana/wallet-adapter-react';
import { useEffect, useRef, useState } from 'react';
import { askWallet, stopAsking, useAsking } from '../shared/dazzle/ui/dock';
import { useOpened } from '../shared/dazzle/ui/hooks';
import { shorten } from '../shared/format';
import { Button, ErrorText } from '../shared/ui';
import { SignIn, useSession } from '../shared/wallet';
import { PhantomLink } from './phantom-link';

/** The wallet button of a page. It opens the choice of a wallet and closes it again. */
export function WalletButton({ short = false }: { short?: boolean }) {
  const { publicKey, connecting } = useWallet();
  const open = useAsking() !== null;
  const toggle = () => (open ? stopAsking() : askWallet());
  if (!publicKey) {
    return (
      <Button className="purse-button" aria-label="Connect wallet" aria-expanded={open} disabled={connecting} onClick={toggle}>
        {short ? 'Connect' : 'Connect wallet'}
      </Button>
    );
  }
  return (
    <button type="button" className="purse" aria-expanded={open} disabled={connecting} onClick={toggle}>
      <i className="pane you" aria-hidden />
      <b><span className="visually-hidden">Wallet </span>{shorten(publicKey.toBase58())}</b>
    </button>
  );
}

type Adapter = Wallet['adapter'];

// A wallet also reports a refused signature and a failed disconnect as an error. Only these mean that it did not connect.
const NOT_CONNECTED = ['WalletConnectionError', 'WalletNotReadyError', 'WalletAccountError', 'WalletPublicKeyError'];

/** Calls back when the wallet could not be connected. Returns what stops the listening. */
export function onRefusal(adapter: Pick<Adapter, 'connected' | 'on' | 'off'>, refused: () => void) {
  const fail = (error: Error) => {
    if (!adapter.connected && NOT_CONNECTED.includes(error.name)) refused();
  };
  adapter.on('error', fail);
  return () => void adapter.off('error', fail);
}

/**
 * Choosing a wallet, and what can be done with the chosen one. It stands where the pier was.
 * Connecting asks the wallet for nothing; signing in is a separate step the user chooses.
 */
export function Wallets({ what }: { what: string }) {
  const { wallets, wallet, select, publicKey, connecting, disconnect } = useWallet();
  const { me, signOut } = useSession();
  const [refused, setRefused] = useState('');
  const opened = useOpened(stopAsking);

  // Done as soon as the wallet has answered.
  const connected = useRef(Boolean(publicKey));
  useEffect(() => {
    if (publicKey && !connected.current) stopAsking();
    connected.current = Boolean(publicKey);
  }, [publicKey]);

  useEffect(() => {
    const listening = wallets.map(({ adapter }) => onRefusal(adapter, () => setRefused(adapter.name)));
    return () => listening.forEach((stop) => stop());
  }, [wallets]);

  const title = publicKey ? 'Your wallet' : `Connect a wallet ${what}`.trim();
  return (
    <div className="wallets" role="group" aria-label={title} {...opened}>
      <h2 className="title verdict">{title}</h2>
      {publicKey ? (
        <div className="mt-5 flex flex-col items-start gap-2">
          {me === undefined ? <p role="status">Checking whether you are signed in.</p>
            : me ? <Button onClick={() => void signOut()}>Sign out</Button> : <SignIn />}
          <button type="button" className="link back" onClick={() => void disconnect()}>Disconnect</button>
        </div>
      ) : (
        <>
          {wallets.length ? (
            <ul className="wallet-list">
              {wallets.map(({ adapter, readyState }) => (
                <li key={adapter.name}>
                  <button type="button" disabled={connecting} onClick={() => { setRefused(''); select(adapter.name); }}>
                    {adapter.icon.startsWith('data:image/') && <img src={adapter.icon} alt="" width={28} height={28} />}
                    <b>{adapter.name}</b>
                    <span>{connecting && wallet?.adapter === adapter ? 'Answer in the wallet' : readyState === 'Installed' ? 'In this browser' : 'On this phone'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="why">No Solana wallet found. Install Phantom, Solflare or Backpack.</p>}
          <PhantomLink />
          {refused && <ErrorText>{refused} did not connect. Choose it again to try once more.</ErrorText>}
          <p className="small soft">Connecting shows us your address and nothing else.</p>
        </>
      )}
      <button type="button" className="link back" onClick={stopAsking}>{publicKey ? 'Close' : 'Not now'}</button>
    </div>
  );
}

/** The wallet on a page that has no frame yet: the button, and the choice under it. */
export function WalletMenu() {
  const asking = useAsking();
  return (
    <div className="flex max-w-full flex-col items-end gap-2">
      <div className="flex flex-wrap items-center justify-end gap-3">
        {asking === null && <PhantomLink />}
        <WalletButton />
      </div>
      {asking !== null && <div className="w-96 max-w-full bg-panel px-6 pb-4"><Wallets what={asking} /></div>}
    </div>
  );
}
