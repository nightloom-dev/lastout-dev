'use client';

import { CAPTAIN_SHARE_BPS, DURATION_SECS, HEADSTART_SECS, MIN_BOARDING, STAKE } from '@lastout/core';
import Link from 'next/link';
import { useRef, type ReactNode } from 'react';
import { Counters } from '../shared/counters';
import { FEE, VIBED } from '../shared/dazzle/money';
import { Frame } from '../shared/dazzle/ui/Frame';
import { Headline } from '../shared/dazzle/ui/Headline';
import { useSide, useStill } from '../shared/dazzle/ui/hooks';
import { OpenSeaStrip, ScenePicture, ShipPicture } from '../shared/dazzle/ui/Pictures';
import { Lines } from '../shared/dazzle/ui/Pier';
import { usd } from '../shared/format';
import { linksFor } from '../shared/site-header';
import { useLoad, type Load } from '../shared/use-load';
import { account } from './betrayal-panel';
import './how.css';
import { LIMITS, STOCK_NOTICE } from './lock-limits';
import { useChainNow } from './live';
import { TryToLeave, useAttempt } from './try-to-leave';
import { activeShips, parseVoyages, phaseOf } from './view';
import { WalletButton, Wallets } from '../shared/wallet-menu';

type Voyages = ReturnType<typeof parseVoyages>;

/** The ship in the pictures is an example, so it is painted after the site and not after somebody's voyage. */
const EXAMPLE = 'lastout';
const TITLE = [['HOW THE LOCK WORKS'], ['HOW THE LOCK', 'WORKS']];
const LIMITS_TITLE = [['THE LOCK CAN’T']];
const NO_PROMISE = 'The lock gives the crew time to react. It does not promise a price or a profit.';
const LINKS = linksFor('/how');

const programId = process.env.NEXT_PUBLIC_PROGRAM_ID;
const share = (part: number) => `${(part * 100).toFixed(1)}%`;

const TERMS: [string, string][] = [
  ['A captain locks', `${usd(STAKE.min)} to ${usd(STAKE.max)}`],
  ['A seat', `from ${usd(MIN_BOARDING)}`],
  ['Head start for the crew', `${HEADSTART_SECS.min / 60} to ${HEADSTART_SECS.max / 60} minutes`],
  ['Longest voyage', `${DURATION_SECS.max / 86_400} days`],
  ['Fee on every trade', `${share(FEE)} + ${share(VIBED)} Vibed`],
  ['The captain gets', `${Number(CAPTAIN_SHARE_BPS) / 100}% of our ${share(FEE)}`],
];

const STORY = [
  ['Lock', 'The captain buys a token and locks it in a program on Solana. Nobody, the captain included, can take it out early.'],
  ['Board', 'Passengers buy the same token into their own wallets. They can sell whenever they like.'],
  ['Horn', 'Before leaving, the captain sounds the horn. If they never do, it sounds by itself before the voyage expires.'],
  ['Captain', 'The horn starts a head start of 1 to 10 minutes. Only when it is over can the captain take the position back.'],
] as const;

/** The title of the block is the first half of every sentence. */
const CANT = [
  ['see another wallet', LIMITS.wallet],
  ['hold what was kept outside', LIMITS.loose],
  ['stop a price from falling', 'You can leave before the captain, and that is all it gives you. If the token falls, everybody aboard loses.'],
  ['overrule an issuer', `${LIMITS.issuer} ${STOCK_NOTICE}`],
  ['vouch for us', LIMITS.key],
] as const;

/** How the lock works, what it can't do, and where to check both. */
export function HowScreen() {
  const voyages = useLoad('/api/voyages', parseVoyages, 10_000);
  const now = useChainNow(voyages.data?.skew ?? 0);
  const attempt = useAttempt(now);
  const hero = useRef<HTMLElement>(null);
  const side = useSide();
  const still = useStill();
  const toTop = () => window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
  const run = () => {
    // Away from the picture the sheet of a phone keeps to one line, and the answer needs more.
    if (!side) toTop();
    attempt.run();
  };
  return (
    <Frame
      className="how"
      links={LINKS}
      notes={<Counters />}
      wallet={(short) => <WalletButton short={short} />}
      wallets={(what) => <Wallets what={what} />}
      pierLabel="Try to break it"
      scene={attempt.scene}
      away={hero}
      pier={
        <>
          <button type="button" className="pier-ship" onClick={toTop}>
            <b>The lock</b>
            <span>Try to break it</span>
          </button>
          <TryToLeave attempt={attempt} onRun={run}>
            <Lines rows={TERMS} />
          </TryToLeave>
        </>
      }
    >
      <section ref={hero} className="how-hero" aria-labelledby="how-title">
        <ScenePicture address={EXAMPLE} lock={1} fill={0.43} label="A painted ship with lit windows: under the lock its stripes stand still" />
        <div className="how-words">
          <Headline id="how-title" as="h1" label="How the lock works" splits={TITLE} className="how-title" />
          <p className="lead how-line">{NO_PROMISE}</p>
        </div>
      </section>
      <div className="how-rest">
        <section className="how-story" aria-labelledby="story-title">
          <h2 id="story-title" className="title">The captain leaves last</h2>
          <ol className="how-rows">
            {STORY.map(([name, text]) => <li key={name}><b className="head">{name}</b><span>{text}</span></li>)}
          </ol>
        </section>
        <section className="how-cant" aria-label="What it does not guarantee">
          <Headline label="The lock can’t" splits={LIMITS_TITLE} className="how-cant-title" />
          <dl>
            {CANT.map(([can, why]) => <div key={can}><dt>{can}</dt><dd>{why}</dd></div>)}
          </dl>
        </section>
        <section className="how-pair" aria-label="With a lock and without one">
          <div>
            <ShipPicture address={EXAMPLE} turn={0} mirror={0} pad={0} fill={0.43} />
            <h2 className="title">Under the lock</h2>
            <ShipsNow load={voyages} now={now} />
          </div>
          <div>
            <OpenSeaStrip address={EXAMPLE} units={1034} />
            <h2 className="title">On the open sea</h2>
            <p className="how-what">Somebody calls a token, you follow, and a minute later they can sell it to you. You can’t see it coming.</p>
          </div>
        </section>
        <Check load={voyages} now={now} />
      </div>
    </Frame>
  );
}

/** What is at sea right now, counted from the same list as the page with the voyages. */
export function ShipsNow({ load, now }: { load: Load<Voyages>; now: number }) {
  const { data, error, loadedAt, stale, retry } = load;
  const ships = data && activeShips(data.voyages, now);
  const inPhase = (phase: string) => ships?.filter((v) => phaseOf(v, now) === phase).length;
  return (
    <div className="how-now">
      {error && (
        <>
          <p className="refusal" role="alert">{error}</p>
          <button type="button" className="slab" onClick={retry}>Retry</button>
        </>
      )}
      {!ships && !error && <p className="how-what" role="status">Loading…</p>}
      {ships && (error || stale) && <p className="how-what">Showing data from {new Date(loadedAt).toLocaleTimeString('en-US')}.</p>}
      {ships?.length === 0 && <p className="how-what">No voyage is locked right now. <Link className="link" href="/launch">Launch the first one</Link></p>}
      {ships && ships.length > 0 && (
        <>
          <p className="how-sum">{inPhase('active')}</p>
          <p className="how-what">locked right now. The program does not let these captains sell what they locked before their crew can.</p>
          <dl className="how-count">
            <div><dt>Horn sounded, the crew goes first</dt><dd>{inPhase('horn')}</dd></div>
            <div><dt>Head start over, the captain can leave</dt><dd>{inPhase('unlocked')}</dd></div>
          </dl>
        </>
      )}
    </div>
  );
}

const Proof = ({ address }: { address: string }) => (
  <a className="link" href={account(address)} target="_blank" rel="noreferrer">Open on Solscan</a>
);

/** Where to check what is said above. What can't be checked yet says so. */
function Check({ load, now }: { load: Load<Voyages>; now: number }) {
  const ship = load.data && activeShips(load.data.voyages, now)[0];
  const rows: [what: string, text: string, state: ReactNode][] = [
    ['The program', 'It holds the captain’s tokens and the time of the horn. The crew’s money never goes through it.',
      programId ? <Proof address={programId} /> : <i>no address yet</i>],
    ['Every lock', 'Each voyage has an account of its own on the chain.',
      ship ? <Proof address={ship.pda} /> : <i>{load.data ? 'no lock right now' : 'not read yet'}</i>],
    ['The source', 'A script rebuilds the program from its code and compares it with the one on the chain.', <i key="source">no link yet</i>],
    ['The key', 'The team holds the upgrade key until January 6, 2027. After that the key is either revoked or kept, and this page will say which.',
      <i key="key">held by the team</i>],
  ];
  return (
    <section className="how-check" aria-labelledby="check-title">
      <h2 id="check-title" className="title">Don’t take our word for it</h2>
      <p className="lead">What can be checked has a link. What can’t be checked yet says so.</p>
      <ul className="how-rows">
        {rows.map(([what, text, state]) => <li key={what}><b className="head">{what}</b><span>{text}</span>{state}</li>)}
      </ul>
      <p className="how-links">
        <Link className="link" href="/">Back to the voyages</Link>
        <Link className="link" href="/launch">Launch a ship</Link>
      </p>
    </section>
  );
}
