'use client';

import { usePathname } from 'next/navigation';
import type { ComponentProps } from 'react';
import { Counters } from './counters';
import { Frame } from './dazzle/ui/Frame';
import { linksFor } from './site-header';
import { WalletButton, Wallets } from './wallet-menu';

type Props = Omit<ComponentProps<typeof Frame>, 'links' | 'notes' | 'wallet' | 'wallets'>;

/** The frame with what is the same on every page: the menu, the two counters and the wallet. */
export function PageFrame(props: Props) {
  return (
    <Frame
      links={linksFor(usePathname())}
      notes={<Counters />}
      wallet={(short) => <WalletButton short={short} />}
      wallets={(what) => <Wallets what={what} />}
      {...props}
    />
  );
}
