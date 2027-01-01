'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';
import { Counters } from '../shared/counters';
import { Frame } from '../shared/dazzle/ui/Frame';
import { Headline } from '../shared/dazzle/ui/Headline';
import { useDesk, useSide } from '../shared/dazzle/ui/hooks';
import { CopyLink, Lines } from '../shared/dazzle/ui/Pier';
import { ShipPicture } from '../shared/dazzle/ui/Pictures';
import { count } from '../shared/dazzle/words';
import { shorten } from '../shared/format';
import { linksFor } from '../shared/site-header';
import { useLoad } from '../shared/use-load';
import { useSession } from '../shared/wallet';
import { WalletButton, Wallets } from '../shared/wallet-menu';
import type { CaptainProfile } from './captains';
import { atSea, cleanExits, fillOf, nameOf, pageOf, signed, useTokenNames, Wait, type NameOfToken } from './crew';
import type { VoyageLog } from './metrics';
import './captains.css';

// Our own route answers in this shape. Metrics move with trades, not with seconds, so the page reads them once.
const parseProfile = (json: unknown) => json as CaptainProfile;

const EXIT: Record<NonNullable<VoyageLog['exit']>, string> = {
  clean: 'The crew left at a better price than the captain', not_clean: 'The captain left at a better price than the crew', unverified: 'Unverified: no sale to compare',
};
const PHASE: Record<VoyageLog['phase'], string> = { active: 'Boarding', horn: 'Horn sounded', unlocked: 'Captain is free to leave', closed: 'Closed' };

function Page({ label, pier, children }: { label?: string; pier: ReactNode; children: ReactNode }) {
  return (
    <Frame
      className="profile"
      links={linksFor(usePathname())}
      notes={<Counters />}
      wallet={(short) => <WalletButton short={short} />}
      wallets={(what) => <Wallets what={what} />}
      pierLabel={label}
      pier={pier}
    >
      <div className="fleets">{children}</div>
    </Frame>
  );
}

/** One captain: both sides of their ship, what came of their crews, and the way aboard. */
export function CaptainScreen({ handle }: { handle: string }) {
  const load = useLoad(`/api/captains/${encodeURIComponent(handle)}`, parseProfile, null);
  const { me } = useSession();
  const token = useTokenNames();
  const c = load.data;
  const name = c ? nameOf(c) : '';
  const splits = useMemo(() => [[name]], [name]);
  if (!c) {
    return (
      <Page pier={(
        <>
          <h2 className="title verdict" tabIndex={-1} data-arrive>Look at the others</h2>
          <p className="why">Everybody who has locked their own money is on one page.</p>
          <Link className="slab go calm-go" href="/captains">All captains</Link>
        </>
      )}>
        <h1 className="page-title">Captain</h1>
        <div className="cap-wait cap-wait-bare"><Wait load={load} /></div>
      </Page>
    );
  }
  const mine = c.wallet === me?.wallet;
  const sea = atSea(c);
  const past = c.voyages.filter((v) => v.phase === 'closed');
  const best = sea.find((v) => v.phase === 'active');
  const show = best ?? sea[0];
  const drawn = show ?? past[0];
  return (
    <Page label={mine ? 'Your profile' : 'Sail with this captain'} pier={mine ? <Own captain={c} /> : <Follow captain={c} best={best} token={token} />}>
      <section className="plan" aria-labelledby="handle">
        <h1 id="handle" aria-label={name}><Headline as="p" splits={splits} className="plan-name" /></h1>
        <p className="lead">
          {[c.place ? `#${c.place}` : 'New captain', c.isGenesis && 'Genesis Captain', mine && 'This is you, as everybody else sees you'].filter(Boolean).join(' · ')}
          {' · '}<a className="link" href={`https://solscan.io/account/${c.wallet}`} target="_blank" rel="noreferrer">{shorten(c.wallet)} on Solscan</a>
        </p>
        {drawn && (
          <>
            <div className="sides">
              {(['port', 'starboard'] as const).map((side) => <ShipPicture key={side} address={drawn.pda} side={side} turn={0} mirror={0} pad={0} fill={show && fillOf(show)} night={show && !best ? 1 : 0} bare={!show} label={`The ${side} side of the ship`} />)}
            </div>
            <p className="side-names small">
              <span>{token(drawn.mint)}, port side</span>
              <span>The two sides never match. On the real ships they did not either.</span>
              <span>{token(drawn.mint)}, starboard side</span>
            </p>
          </>
        )}
      </section>

      <Record captain={c} token={token} />

      <section aria-label="Voyage log">
        {sea.length > 0 && <Log title="At sea now" voyages={sea} token={token} />}
        {past.length > 0 && <Log title="Came home" voyages={past} token={token} />}
      </section>
    </Page>
  );
}

function Record({ captain: c, token }: { captain: CaptainProfile; token: NameOfToken }) {
  return (
    <section className="facts" aria-label="Record">
      {c.isNew && (
        <p>
          <span><b>New captain.</b> {c.closedVoyages ? `${count(c.closedVoyages, 'voyage')} closed.` : 'The first voyage is still on.'}</span>
          <small>It takes three closed voyages before the numbers say anything</small>
        </p>
      )}
      <p>
        <span>{c.crewRoiPercent === null ? 'Their crews have sold nothing yet.' : <>Crews made <b>{signed(c.crewRoiPercent)}</b> on what they sold.</>}</span>
        <small>Crew Realized ROI, {count(c.voyages.length, 'voyage')}</small>
      </p>
      <p>
        <span>{c.verifiedExits ? <>They got the better price in <b>{cleanExits(c)} of {c.verifiedExits}</b>.</> : 'No verified exits yet.'}</span>
        <small>Clean Exit Rate{c.cleanExitPercent !== null && `, ${c.cleanExitPercent}%`}</small>
      </p>
      {c.unlocked.map((u) => (
        <p key={u.mint} className="cap-loose">
          <span>{u.amount === null ? <>There may be more of <b>{token(u.mint)}</b> outside the lock.</> : <><b>{u.amount} {token(u.mint)}</b> outside the lock.</>}</span>
          <small>{u.amount === null ? 'The captain’s wallet could not be read now' : 'The captain can sell this part at any time'}</small>
        </p>
      ))}
    </section>
  );
}

function Log({ title, voyages, token }: { title: string; voyages: VoyageLog[]; token: NameOfToken }) {
  return (
    <div className="past">
      <h2 className="title">{title}</h2>
      <ul>
        {voyages.map((v) => (
          <li key={v.pda}>
            <ShipPicture address={v.pda} turn={0} mirror={0} pad={0} bare={v.phase === 'closed'} night={v.phase === 'horn' || v.phase === 'unlocked' ? 1 : 0} fill={fillOf(v)} className="past-ship" />
            <p className="past-name">
              <Link href={`/v/${v.pda}`}>{token(v.mint)}</Link>
              <span>{v.createdAt.slice(0, 10)}, {v.crew} in the crew</span>
            </p>
            <p className="past-state">{v.exit ? EXIT[v.exit] : PHASE[v.phase]}</p>
            <p className="past-made">
              <b>{v.crewRoiPercent === null ? '—' : signed(v.crewRoiPercent)}</b>
              <span>{v.crewRoiPercent === null ? 'no sales yet' : 'crew made'}</span>
            </p>
            {v.skinPercent !== null && <p className="past-skin"><b>{v.skinPercent}%</b><span>Skin-in-the-Game</span></p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const Totals = ({ captain: c }: { captain: CaptainProfile }) => (
  <Lines rows={[['At sea now', String(atSea(c).length)], ['Closed voyages', String(c.closedVoyages)]]} />
);

function Follow({ captain: c, best, token }: { captain: CaptainProfile; best?: VoyageLog; token: NameOfToken }) {
  const side = useSide();
  const desk = useDesk();
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>{best ? `Sail with ${nameOf(c)}` : 'No ship to board now'}</h2>
      {best ? (
        <>
          <p className="why"><b>{token(best.mint)}</b> is at sea with {best.crew} aboard. The horn has not sounded.</p>
          {desk && <ShipPicture address={best.pda} turn={0} mirror={0} pad={0} fill={fillOf(best)} className="cap-best" />}
          <Link className="slab go calm-go" href={`/v/${best.pda}`}>See the {token(best.mint)} ship</Link>
        </>
      ) : (
        <>
          <p className="why">{atSea(c).length ? 'The horn has sounded on their ships.' : 'All their ships are home.'}</p>
          <Link className="slab go calm-go" href="/">See other ships</Link>
        </>
      )}
      {side && <Totals captain={c} />}
      {side && <Link className="link back cap-all" href="/captains">All captains</Link>}
    </>
  );
}

function Own({ captain: c }: { captain: CaptainProfile }) {
  const side = useSide();
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>Your profile</h2>
      <p className="why">Show it to the people you want aboard. It tells them how your crews did, and you can’t touch those numbers.</p>
      <div className="ride">
        <CopyLink to={pageOf(c)} text="Copy profile link" className="slab go" />
        {side && <Link className="slab pale" href="/launch">Launch another ship</Link>}
      </div>
      {side && <Totals captain={c} />}
      {side && <Link className="link back cap-all" href="/captains">All captains</Link>}
    </>
  );
}
