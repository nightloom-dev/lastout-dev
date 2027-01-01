'use client';

import type { ReactNode } from 'react';
import { z } from 'zod';
import { usd } from './format';
import { marketVolume, parseTokens, TOKENS_PATH } from './market';
import { useLoad, type Load } from './use-load';

const statsSchema = z.object({ voyages: z.number(), passengers: z.number(), volumeUsdc: z.string().regex(/^\d+$/) });
type Stats = z.infer<typeof statsSchema>;
const parseStats = (json: unknown): Stats => statsSchema.parse(json);

const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const programId = process.env.NEXT_PUBLIC_PROGRAM_ID;

export function Counter<T>({ name, load, children }: { name: string; load: Load<T>; children: (data: T) => ReactNode }) {
  return (
    <div role="group" aria-label={name} className="flex flex-wrap items-baseline gap-x-2">
      <p className="soft">{name}</p>
      {load.data !== undefined ? <p className="font-semibold">{children(load.data)}
          {load.error && <span className="soft"> · not updating</span>}
          {(load.error || load.stale) && <span className="soft"> · data from {new Date(load.loadedAt).toLocaleTimeString('en-US')}</span>}
        </p>
        : <p className="soft">{load.error ? 'Unavailable' : 'Loading…'}</p>}
    </div>
  );
}

export function ProtocolFigures({ voyages, passengers, volumeUsdc, program }: Stats & { program?: string }) {
  const text = `${usd(volumeUsdc)} traded · voyages: ${voyages} · passengers: ${passengers}`;
  if (!program) return <>{text}</>;
  return <a className="-mb-2 inline-flex max-[559px]:-mt-2 min-h-11 min-w-11 items-center underline" href={`https://solscan.io/account/${program}`} target="_blank" rel="noreferrer">{text}</a>;
}

/** The market and our protocol are counted apart: the big number is never passed off as ours. */
export function Counters() {
  const market = useLoad(TOKENS_PATH, parseTokens, 30_000);
  const protocol = useLoad('/api/stats', parseStats, 30_000);
  return (
    <div className="header-notes">
      <Counter name="Market volume" load={market}>
        {(tokens) => {
          const volume = marketVolume(tokens);
          return volume === null ? 'Not reported' : `${compact.format(volume)} in 24h, listed tokens`;
        }}
      </Counter>
      <Counter name="Protocol volume" load={protocol}>{(s) => <ProtocolFigures {...s} program={programId} />}</Counter>
    </div>
  );
}
