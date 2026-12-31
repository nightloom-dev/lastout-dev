import type { ReactNode } from 'react';
import { WalletRoot } from '../../src/shared/wallet';
import { WalletMenu } from '../../src/voyage/wallet-menu';

export default function TradeLayout({ children }: { children: ReactNode }) {
  return (
    <WalletRoot>
      <div className="flex justify-end px-4 pt-3"><WalletMenu /></div>
      <main className="mx-auto max-w-7xl px-4 py-4">{children}</main>
    </WalletRoot>
  );
}
