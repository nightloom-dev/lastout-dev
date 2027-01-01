import type { VoyageView } from '@lastout/core';
import type { MarketToken } from '../shared/market';

/** What the lock does not protect from. */
export const LIMITS = {
  wallet: 'The captain may have a second wallet holding the same token.',
  loose: 'The captain can sell any tokens they did not lock, at any time.',
  issuer: 'The issuer of a stock can freeze or pause the token.',
  key: 'While the program has an upgrade key, the team can replace the program.',
};

/** It stands next to every lock we show. */
export function LockLimits() {
  return (
    <ul aria-label="What the lock does not guarantee" className="list-disc pl-5 text-sm text-muted">
      {Object.values(LIMITS).map((limit) => <li key={limit}>{limit}</li>)}
    </ul>
  );
}

/** The voyage knows a listed stock by itself, so the notice stays when the market does not answer. */
export const isStock = (mode: VoyageView['mode'] | undefined, token: MarketToken | undefined) => mode === 'conviction' || token?.stock === true;

export const STOCK_NOTICE = 'Tokenized stocks are not available to US residents and may not give shareholder rights.';
