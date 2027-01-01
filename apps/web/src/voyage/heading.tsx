import type { VoyageView } from '@lastout/core';
import { useMemo } from 'react';
import { Headline } from '../shared/dazzle/ui/Headline';
import { gateOf, standOf, verdictOf, type Kind } from '../shared/dazzle/verdict';
import { large, percent, price } from '../shared/dazzle/words';
import { phaseOf } from './view';
import type { MarketToken } from '../shared/market';

/** The price against the captain's, a share of it; null while one of the two is not known. */
export function gainOf(voyage: VoyageView, now: number | undefined): number | null {
  const paid = Number(voyage.entryPrice ?? 0);
  return now && paid > 0 ? now / paid - 1 : null;
}

/** The name, the price and what the market says of the token. */
export function Heading({ name, symbol, price: now, gain, kind, token }: {
  name: string; symbol: boolean; price?: number; gain: number | null; kind: Kind; token?: MarketToken;
}) {
  // An address is not written in capitals: that would be another address.
  const splits = useMemo(() => [[symbol ? name.toUpperCase() : name]], [name, symbol]);
  return (
    <>
      <Headline as="h1" label={name} splits={splits} className="ticker" />
      {now !== undefined && (
        <p className="quote head">
          <span>{price(now)}</span>
          {gain !== null && (
            <small>{`${gain < 0 ? 'down' : 'up'} ${percent(Math.abs(gain)).replace('+', '')} since the lock`}</small>
          )}
        </p>
      )}
      {token && (
        <p className="passport small">
          <span>{kind === 'stock' ? 'Tokenized stock on Solana' : 'Solana token'}</span>
          {token.change24h != null && <span>24 h <b>{percent(token.change24h / 100)}</b></span>}
          {token.volume24h != null && <span>Volume, 24 h <b>{large(token.volume24h)}</b></span>}
        </p>
      )}
    </>
  );
}

/** May anyone board now, and what the verdict makes of the time and the room left. */
export function gateAt(voyage: VoyageView, now: number) {
  const slippage = voyage.impactBps === null ? null : voyage.impactBps / 100;
  const toHorn = Date.parse(voyage.autoHornAt) - now;
  return { slippage, toHorn, gate: gateOf({ phase: phaseOf(voyage, now), slippage, toHorn, boardingOpen: voyage.boardingOpen }) };
}

/** Whether it is worth boarding, in one line, and why. */
export function Verdict({ voyage, now, gain, kind }: { voyage: VoyageView; now: number; gain: number | null; kind: Kind }) {
  const { gate, slippage, toHorn } = gateAt(voyage, now);
  const { title, why } = verdictOf({ gate, stand: standOf(gain, kind), gain, slippage, headstart: voyage.headstartSecs, toHorn });
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>{title}</h2>
      <p className="why">{why}</p>
    </>
  );
}
