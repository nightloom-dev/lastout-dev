import type { ReactNode } from 'react';
import { PlainPage } from '../../src/shared/plain-page';
import { WalletRoot } from '../../src/shared/wallet';
import { AlarmWatch } from '../../src/voyage/alarm';

export default function CrewLayout({ children }: { children: ReactNode }) {
  return (
    <WalletRoot>
      <AlarmWatch><PlainPage className="max-w-3xl py-8">{children}</PlainPage></AlarmWatch>
    </WalletRoot>
  );
}
