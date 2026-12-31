'use client';

import Link from 'next/link';
import { shorten } from '../shared/format';
import { Button, ErrorText, Panel } from '../shared/ui';
import { useLoad, type Load } from '../shared/use-load';
import type { CaptainProfile, CaptainView } from './captains';
import type { VoyageLog } from './metrics';

// Our own routes answer in these shapes. Metrics move with trades, not with seconds, so a page reads them once.
const parseDeck = (json: unknown) => (json as { captains: CaptainView[] }).captains;
const parseProfile = (json: unknown) => json as CaptainProfile;

function Wait({ load }: { load: Load<unknown> }) {
  if (load.data !== undefined) return null;
  if (!load.error) return <p role="status">Loading…</p>;
  return <div className="flex flex-col items-start gap-2"><ErrorText>{load.error}</ErrorText><Button onClick={load.retry}>Retry</Button></div>;
}

const signed = (n: number | null) => (n === null ? 'no sales yet' : `${n > 0 ? '+' : ''}${n}%`);
const nameOf = (c: CaptainView) => (c.handle ? `@${c.handle}` : shorten(c.wallet));
const Badges = ({ c }: { c: CaptainView }) => (
  <span className="text-muted">{[c.place ? `#${c.place}` : 'New captain', c.isGenesis && 'Genesis Captain'].filter(Boolean).join(' · ')}</span>
);

function Facts({ rows }: { rows: [name: string, value: string][] }) {
  return (
    <dl className="flex flex-col gap-1">
      {rows.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4"><dt className="text-muted">{name}</dt><dd className="text-right">{value}</dd></div>
      ))}
    </dl>
  );
}
const factsOf = (c: CaptainView): [string, string][] => [
  ['Crew Realized ROI', signed(c.crewRoiPercent)],
  ['Clean Exit Rate', c.cleanExitPercent === null ? 'no verified exits' : `${c.cleanExitPercent}% of ${c.verifiedExits}`],
  ['Voyages', `${c.voyages.length}, closed ${c.closedVoyages}`],
];

export function CaptainsScreen() {
  const load = useLoad('/api/captains', parseDeck, null);
  const captains = load.data;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Captains</h1>
      <p className="text-muted">Ranked by what their crews really made. A place needs three closed voyages.</p>
      <Wait load={load} />
      {captains?.length === 0 && <p>No voyages yet. <Link className="underline" href="/launch">Launch the first one</Link></p>}
      <ul className="flex flex-col gap-3">
        {captains?.map((c) => (
          <li key={c.wallet} className="rounded-box border border-line bg-panel p-4">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <Link className="font-semibold underline" href={`/c/${c.handle ? `@${c.handle}` : c.wallet}`}>{nameOf(c)}</Link><Badges c={c} />
            </div>
            <Facts rows={factsOf(c)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const EXIT: Record<NonNullable<VoyageLog['exit']>, string> = {
  clean: 'The crew left at a better price than the captain', not_clean: 'The captain left at a better price than the crew', unverified: 'Unverified: no sale to compare',
};
const PHASE: Record<VoyageLog['phase'], string> = { active: 'Boarding', horn: 'Horn sounded', unlocked: 'Captain is free to leave', closed: 'Closed' };

export function CaptainScreen({ handle }: { handle: string }) {
  const load = useLoad(`/api/captains/${encodeURIComponent(handle)}`, parseProfile, null);
  const c = load.data;
  if (!c) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="text-2xl font-semibold">Captain</h1>
        <Wait load={load} />
        <Link className="underline" href="/captains">All captains</Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h1 className="text-2xl font-semibold">{nameOf(c)}</h1><Badges c={c} /></div>
      <a className="text-muted underline" href={`https://solscan.io/account/${c.wallet}`} target="_blank" rel="noreferrer">{shorten(c.wallet)} on Solscan</a>
      <Panel title="Record">
        <Facts rows={factsOf(c)} />
        {c.unlocked.map((u) => (
          <p key={u.mint} className="mt-3 text-warn">
            {u.amount === null ? `The captain's wallet could not be read now: there may be more of ${shorten(u.mint)} outside the lock.`
              : `Outside the lock: ${u.amount} of ${shorten(u.mint)}. The captain can sell this part at any time.`}
          </p>
        ))}
      </Panel>
      <Panel title="Voyage log">
        <ul className="flex flex-col gap-4">
          {c.voyages.map((v) => (
            <li key={v.pda}>
              <Link className="underline" href={`/v/${v.pda}`}>{shorten(v.mint)}, {v.createdAt.slice(0, 10)}</Link>
              <Facts rows={[
                ['State', PHASE[v.phase]], ['Crew', String(v.crew)], ['Crew Realized ROI', signed(v.crewRoiPercent)],
                ...(v.exit ? [['Exit', EXIT[v.exit]] as [string, string]] : []),
                ...(v.skinPercent === null ? [] : [['Skin-in-the-Game', `${v.skinPercent}%`] as [string, string]]),
              ]} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
