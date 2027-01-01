import type { ReactNode } from 'react';
import { PlainPage } from '../../src/shared/plain-page';
import { WalletRoot } from '../../src/shared/wallet';

export default function CrewLayout({ children }: { children: ReactNode }) {
  return <WalletRoot><PlainPage className="max-w-3xl py-8">{children}</PlainPage></WalletRoot>;
}
