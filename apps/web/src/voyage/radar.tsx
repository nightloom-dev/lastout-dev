import Link from 'next/link';
import type { MarketToken } from '../shared/market';
import { STOCK_NOTICE } from './lock-limits';
import { change, trending } from './view';

export function Radar({ tokens }: { tokens: MarketToken[] }) {
  const shown = trending(tokens);
  return (
    <>
      <ul className="flex flex-col gap-2">
        {shown.map((t) => (
          <li key={t.mint} className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{t.symbol}{t.stock && <span className="text-muted"> · Stock</span>}</span>
            {typeof t.change24h === 'number' && (
              <span className={t.change24h < 0 ? 'text-danger' : 'text-ok'}>{change(t.change24h)}</span>
            )}
            <Link href={`/launch?mint=${encodeURIComponent(t.mint)}`} className="inline-flex min-h-11 min-w-11 items-center text-sm underline" aria-label={`Launch ${t.symbol}`}>Launch</Link>
          </li>
        ))}
      </ul>
      {shown.some((t) => t.stock) && <p className="mt-3 text-sm text-muted">{STOCK_NOTICE}</p>}
    </>
  );
}
