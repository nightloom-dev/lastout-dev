import type { ReactNode } from 'react';
import { WalletRoot } from '../../src/shared/wallet';

export default function CrewLayout({ children }: { children: ReactNode }) {
  return <WalletRoot><main className="mx-auto max-w-3xl px-4 py-8">{children}</main></WalletRoot>;
}
