import type { VoyageView } from '@lastout/core';
import Link from 'next/link';
import type { MarketToken } from '../shared/market';
import { isStock, LockLimits, STOCK_NOTICE } from './lock-limits';
import { captainName, countdown, isBoardingOpen, PHASE_LABEL, phaseOf, tokenName } from './view';

interface Props { now: number; tokens?: MarketToken[] }

function Facts({ voyage, now }: { voyage: VoyageView; now: number }) {
  return (
    <p className="text-sm text-muted">
      <span className="text-ink">{PHASE_LABEL[phaseOf(voyage, now)]}</span> · {countdown(voyage, now)} · Captain {captainName(voyage)}
      {voyage.isGenesis && ' · Genesis Captain (our team)'}
    </p>
  );
}

export function ShipList({ ships, now, tokens }: Props & { ships: VoyageView[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {ships.map((v) => (
        <li key={v.pda}>
          <Link href={`/v/${v.pda}`} className="inline-flex min-h-11 min-w-11 items-center font-medium underline">{tokenName(v.mint, tokens)}</Link>
          <Facts voyage={v} now={now} />
        </li>
      ))}
    </ul>
  );
}

export function FeaturedVoyage({ voyage, now, tokens }: Props & { voyage: VoyageView }) {
  const stock = isStock(voyage.mode, tokens?.find((t) => t.mint === voyage.mint));
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-2xl font-semibold">{tokenName(voyage.mint, tokens)}</h3>
      <Facts voyage={voyage} now={now} />
      <p>{isBoardingOpen(voyage, now) ? '✓ Boarding is open' : '✕ Boarding is closed'}</p>
      <Link href={`/v/${voyage.pda}`} className="inline-flex min-h-11 items-center self-start rounded-box bg-accent px-4 py-2 font-medium text-on-accent">Open the voyage</Link>
      <LockLimits />
      {stock && <p className="text-sm text-muted">{STOCK_NOTICE}</p>}
    </div>
  );
}
