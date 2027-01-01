'use client';

import { useWallet } from '@solana/wallet-adapter-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const PHONE = /Android|iPhone|iPad|iPod/i;

interface Browser { url: string; userAgent: string }

/**
 * A phone browser has no wallet of its own, so the page is offered inside Phantom. The address is built the way the
 * alarm of the bot builds it. A browser of a wallet has an installed wallet and gets no link; the mobile adapter that
 * Android offers is not installed, so it does not count.
 */
export function OpenInPhantom({ url, userAgent, wallets }: Browser & { wallets: { readyState: string }[] }) {
  if (!PHONE.test(userAgent) || wallets.some((w) => w.readyState === 'Installed')) return null;
  const href = `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`;
  return <a className="inline-flex min-h-11 items-center underline" href={href}>Open in Phantom</a>;
}

export function PhantomLink() {
  const { wallets } = useWallet();
  const path = usePathname();
  const [browser, setBrowser] = useState<Browser>();
  // Only the browser knows where it is, and it has the new address once the page is shown.
  useEffect(() => setBrowser({ url: window.location.href, userAgent: navigator.userAgent }), [path]);
  return browser ? <OpenInPhantom {...browser} wallets={wallets} /> : null;
}
