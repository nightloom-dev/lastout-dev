import type { ReactNode } from 'react';
import { PlainPage } from '../../src/shared/plain-page';
import { WalletRoot } from '../../src/shared/wallet';
import { WalletMenu } from '../../src/shared/wallet-menu';
import { AlarmWatch } from '../../src/voyage/alarm';

export default function TradeLayout({ children }: { children: ReactNode }) {
  return (
    <WalletRoot>
      <AlarmWatch>
        <PlainPage className="max-w-7xl py-4" menu={<div className="flex justify-end px-4 pt-3"><WalletMenu /></div>}>{children}</PlainPage>
      </AlarmWatch>
    </WalletRoot>
  );
}
