import Link from 'next/link';
import { Panel } from '../shared/ui';
import { LockLimits, STOCK_NOTICE } from './lock-limits';

export function HowScreen() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">How the lock works</h1>
      <Panel title="The captain leaves last">
        <ol className="list-decimal space-y-2 pl-5">
          <li>The captain buys a token and locks it in a program on Solana. Nobody, the captain included, can take it out early.</li>
          <li>Passengers buy the same token into their own wallets. They can sell whenever they like.</li>
          <li>Before leaving, the captain sounds the horn. If they never do, it sounds by itself before the voyage expires.</li>
          <li>The horn starts a head start of 1 to 10 minutes. Only when it is over can the captain take the position back.</li>
        </ol>
        <p className="mt-3 text-muted">The lock gives the crew time to react. It does not promise a price or a profit.</p>
      </Panel>
      <Panel title="What it does not guarantee">
        <LockLimits />
        <p className="mt-3">
          The team holds the upgrade key until January 6, 2027. After that the key is either revoked or kept, and this page will say which.
        </p>
        <p className="mt-3 text-muted">{STOCK_NOTICE}</p>
      </Panel>
      <p><Link href="/" className="inline-flex min-h-11 min-w-11 items-center underline">Back to the voyages</Link></p>
    </div>
  );
}
