'use client';

import { CAPTAIN_SHARE_BPS } from '@lastout/core';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Counters } from '../shared/counters';
import { Frame } from '../shared/dazzle/ui/Frame';
import { useDesk, useSide } from '../shared/dazzle/ui/hooks';
import { ShipPicture } from '../shared/dazzle/ui/Pictures';
import { count } from '../shared/dazzle/words';
import { shorten } from '../shared/format';
import { parseTokens, TOKENS_PATH } from '../shared/market';
import { linksFor } from '../shared/site-header';
import { useLoad } from '../shared/use-load';
import { useSession } from '../shared/wallet';
import { WalletButton, Wallets } from '../shared/wallet-menu';
import type { CaptainView } from './captains';
import { nameOf, signed, Wait } from './captains-screen';
import type { VoyageLog } from './metrics';
import './captains.css';

const parseDeck = (json: unknown) => (json as { captains: CaptainView[] }).captains;

const ORDERS = [['made', 'Crews made'], ['clean', 'Clean exits']] as const;
type Order = (typeof ORDERS)[number][0];

/** The list comes ranked by what the crews made. A new captain stays below those who have enough voyages to be judged by. */
export function sortCaptains(captains: CaptainView[], order: Order): CaptainView[] {
  if (order === 'made') return captains;
  return [...captains].sort((a, b) => Number(a.isNew) - Number(b.isNew) || (b.cleanExitPercent ?? -1) - (a.cleanExitPercent ?? -1));
}

const atSea = (c: CaptainView) => c.voyages.filter((v) => v.phase !== 'closed');
/** A ship to begin with: its captain has enough voyages, if there is such a captain, and its horn has not sounded. */
export function shipToSee(captains: CaptainView[], me?: string): { captain: CaptainView; ship: VoyageLog } | undefined {
  return [...captains].sort((a, b) => Number(a.isNew) - Number(b.isNew)).filter((c) => c.wallet !== me)
    .flatMap((captain) => captain.voyages.filter((v) => v.phase === 'active').map((ship) => ({ captain, ship })))[0];
}

/** Every window of a ship is a place for one of the crew: 223 are drawn. */
const fillOf = (v: VoyageLog) => Math.min(1, v.crew / 223);
const pageOf = (c: CaptainView) => `/c/${c.handle ? `@${c.handle}` : c.wallet}`;
/** The longer the name, the narrower its letters: it stays on one line while it can. */
const lettersOf = (name: string) => (name.length > 14 ? 'narrow' : name.length > 8 ? 'plain' : undefined);
type NameOfToken = (mint: string) => string;

/** Everybody who has locked their own money, with the ships they have at sea. */
export function CaptainsScreen() {
  const path = usePathname();
  const { me } = useSession();
  const [order, setOrder] = useState<Order>('made');
  const load = useLoad('/api/captains', parseDeck, null);
  // Only the names of the tokens. Without them a ship goes by the address of its token.
  const tokens = useLoad(TOKENS_PATH, parseTokens, null).data;
  const token: NameOfToken = (mint) => tokens?.find((t) => t.mint === mint)?.symbol ?? shorten(mint);
  const captains = load.data;
  return (
    <Frame
      className="captains"
      links={linksFor(path)}
      notes={<Counters />}
      wallet={(short) => <WalletButton short={short} />}
      wallets={(what) => <Wallets what={what} />}
      pierLabel="Whom to sail with"
      pier={<Choose captains={captains} me={me?.wallet} token={token} />}
    >
      <div className="fleets">
        <h1 className="page-title">Captains</h1>
        <div className="cap-head">
          <p className="lead">Ranked by what their crews really made. A place needs three closed voyages.</p>
          {captains && captains.length > 1 && (
            <div className="choice" role="group" aria-label="Sort by">
              {ORDERS.map(([id, name]) => <button key={id} type="button" aria-pressed={order === id} onClick={() => setOrder(id)}>{name}</button>)}
            </div>
          )}
        </div>
        {!captains && <div className="cap-wait"><Wait load={load} /></div>}
        {captains && (
          <ul className="cap-list">
            {sortCaptains(captains, order).map((c) => <Band key={c.wallet} captain={c} mine={c.wallet === me?.wallet} order={order} token={token} />)}
            <li className="cap-none">
              <ShipPicture address="the next captain" turn={0} mirror={0} pad={0} lock={0} phase={0.3} className="cap-none-ship" />
              <p>
                <b>{captains.length ? 'Room for one more' : 'No voyages yet'}</b>
                <span>Lock your own money and you are on this page. {Number(CAPTAIN_SHARE_BPS) / 100}% of our fee on every trade your crew makes is yours.</span>
              </p>
              <Link className="slab pale" href="/launch">{captains.length ? 'Launch a ship' : 'Launch the first one'}</Link>
            </li>
          </ul>
        )}
        {captains && load.stale && <p className="cap-foot small">Data from {new Date(load.loadedAt).toLocaleTimeString('en-US')}.</p>}
      </div>
    </Frame>
  );
}

function Band({ captain: c, mine, order, token }: { captain: CaptainView; mine: boolean; order: Order; token: NameOfToken }) {
  const sea = atSea(c);
  return (
    <li className="cap-band" data-by={order}>
      <div className="cap-who">
        <h2 data-letters={lettersOf(nameOf(c))}><Link href={pageOf(c)}>{nameOf(c)}</Link></h2>
        <p>{[c.place && `#${c.place}`, mine && 'This is you', c.isGenesis ? 'Genesis Captain' : !mine && 'Signed up with a wallet'].filter(Boolean).join(' · ')}</p>
      </div>
      {c.isNew ? (
        <p className="cap-new">
          <b>New captain</b>
          <span>{c.closedVoyages ? `${count(c.closedVoyages, 'closed voyage')}, and it takes three to say anything` : 'The first voyage is not over yet'}</span>
        </p>
      ) : (
        <>
          <p data-of="made"><b>{c.crewRoiPercent === null ? '—' : signed(c.crewRoiPercent)}</b><span>{c.crewRoiPercent === null ? 'no sales yet' : 'crews made'}</span></p>
          <p data-of="clean">
            <b>{c.verifiedExits ? `${c.voyages.filter((v) => v.exit === 'clean').length} of ${c.verifiedExits}` : '—'}</b>
            <span>{c.verifiedExits ? 'clean exits' : 'no verified exits'}</span>
          </p>
        </>
      )}
      <p><b>{c.voyages.length}</b><span>{c.voyages.length === 1 ? 'voyage' : 'voyages'}, {c.closedVoyages} closed</span></p>
      <div className="cap-sea">
        {sea.map((v) => (
          <Link key={v.pda} href={`/v/${v.pda}`} data-horn={v.phase !== 'active' || undefined} aria-label={`${token(v.mint)}, ${v.crew} aboard${v.phase === 'active' ? '' : ', the horn has sounded'}`}>
            <span><b>{token(v.mint)}</b> {v.crew} aboard</span>
            <ShipPicture address={v.pda} turn={0} mirror={0} pad={0} fill={fillOf(v)} night={v.phase === 'active' ? 0 : 1} />
          </Link>
        ))}
        {!sea.length && <span className="cap-ashore">All ships are home</span>}
      </div>
    </li>
  );
}

/** What the two measures mean, and the ship to begin with. */
function Choose({ captains, me, token }: { captains?: CaptainView[]; me?: string; token: NameOfToken }) {
  const side = useSide();
  const desk = useDesk();
  const best = captains && shipToSee(captains, me);
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>Judge them by their crews</h2>
      {side && <p className="why"><b>Crews made</b> is their Crew Realized ROI: what the people aboard got for what they paid. <b>Clean exits</b> counts the voyages on which they sold at a better price than the captain.</p>}
      {best ? (
        <>
          {desk && <ShipPicture address={best.ship.pda} turn={0} mirror={0} pad={0} fill={fillOf(best.ship)} className="cap-best" />}
          <p className="why"><b>{token(best.ship.mint)}</b> of {nameOf(best.captain)} is at sea with {best.ship.crew} aboard. The horn has not sounded.</p>
          <Link className="slab go calm-go" href={`/v/${best.ship.pda}`}>See the {token(best.ship.mint)} ship</Link>
        </>
      ) : captains && (
        <>
          <p className="why">None of their ships is at sea before its horn right now.</p>
          <Link className="slab go calm-go" href="/launch">Launch a ship</Link>
        </>
      )}
      {side && <p className="aside-note">A new captain has no numbers here: with fewer than three closed voyages they would be luck.</p>}
    </>
  );
}
