'use client';

import type { VoyageListOutput, VoyageView } from '@lastout/core';
import Link from 'next/link';
import { useState } from 'react';
import { LoadStates } from '../shared/block';
import { Gauge, Lines } from '../shared/dazzle/ui/Pier';
import { ShipPicture } from '../shared/dazzle/ui/Pictures';
import { nameStyle } from '../shared/dazzle/ui/letters';
import { EXIT_PARTS, exitAt, GAIN_PARTS, gainAt, GATE_WORDS, gateOf, mayBoard, STAND_WORDS, standOf, verdictOf, type Kind } from '../shared/dazzle/verdict';
import { clock, day, hour, moment, percent, stretchOf, widthOf } from '../shared/dazzle/words';
import type { MarketToken } from '../shared/market';
import type { Load } from '../shared/use-load';
import { isStock } from './lock-limits';
import { activeShips, captainName, countdown, gainOf, isBoardingOpen, PHASE_LABEL, phaseOf, timeLeft, tokenName } from './view';

interface Props { now: number; tokens?: MarketToken[] }

const kindOf = (v: VoyageView, tokens?: MarketToken[]): Kind => (isStock(v.mode, tokens?.find((t) => t.mint === v.mint)) ? 'stock' : 'token');

/** What the list says about one ship. Nothing here is guessed: what was not measured stays null. */
function factsOf(v: VoyageView, now: number, tokens?: MarketToken[]) {
  const [phase, left, gain, kind] = [phaseOf(v, now), timeLeft(v, now), gainOf(v, tokens), kindOf(v, tokens)];
  const slippage = v.impactBps === null ? null : v.impactBps / 100;
  const gate = gateOf({ phase, slippage, toHorn: phase === 'active' ? left : null, boardingOpen: v.boardingOpen });
  return { phase, left, gain, kind, slippage, gate, stand: standOf(gain, kind) };
}

/** 100% is not a measured fall: the market has no buyers for the whole volume. */
const exitText = (slippage: number) => (slippage >= 100 ? 'No buyers' : `${slippage.toFixed(1)}%`);

const FILTERS = [['all', 'All'], ['token', 'Tokens'], ['stock', 'Stocks'], ['ended', 'Ended']] as const;
type Filter = (typeof FILTERS)[number][0];

/** Every ship at sea. Those that came home are one press away. */
export function Ships({ load, now, tokens, current }: Props & { load: Load<Pick<VoyageListOutput, 'voyages'>>; current?: string }) {
  const [filter, setFilter] = useState<Filter>('all');
  const shown = (all: VoyageView[]) => (filter === 'ended' ? all.filter((v) => v.closedAt)
    : activeShips(all, now).filter((v) => filter === 'all' || kindOf(v, tokens) === filter));
  const none = filter === 'all' ? <NoShips /> : filter === 'ended' ? 'No voyage has ended yet.' : `No ${filter === 'stock' ? 'stock' : 'token'} is at sea right now.`;
  return (
    <section aria-label="Active Ships">
      <div className="ships-head">
        <h2 className="title">Active Ships</h2>
        <div className="choice" role="group" aria-label="Which ships">
          {FILTERS.map(([id, name]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{name}</button>)}
        </div>
      </div>
      <LoadStates load={load} said="ships-said by-stripes" isEmpty={(d) => !shown(d.voyages).length} empty={none}>
        {(d) => <ShipList ships={shown(d.voyages)} now={now} tokens={tokens} current={current} ended={filter === 'ended'} />}
      </LoadStates>
    </section>
  );
}

const NoShips = () => (
  <p>
    No voyage is locked right now. <Link href="/launch" className="link">Launch the first one</Link> or
    read <Link href="/how" className="link">how the lock works</Link>.
  </p>
);

export function ShipList({ ships, now, tokens, current, ended = false }: Props & { ships: VoyageView[]; current?: string; ended?: boolean }) {
  const heads = ended ? ['Ship', 'Ended', 'Captain'] : ['Ship', 'Time left', 'Your price', 'If all left', 'Captain'];
  return (
    <>
      <p className="board-head small" aria-hidden>{heads.map((name) => <span key={name}>{name}</span>)}</p>
      <ol className="board">
        {ships.map((v) => <Row key={v.pda} voyage={v} now={now} tokens={tokens} on={v.pda === current} />)}
      </ol>
    </>
  );
}

function Row({ voyage: v, now, tokens, on }: Props & { voyage: VoyageView; on: boolean }) {
  const f = factsOf(v, now, tokens);
  const name = tokenName(v.mint, tokens);
  const ended = f.phase === 'closed';
  const horn = !ended && f.phase !== 'active';
  const end = Date.parse(v.closedAt ?? '');
  return (
    <li className="by-stripes" data-horn={horn || undefined} data-on={on || undefined}>
      <ShipPicture address={v.pda} turn={0} mirror={0} pad={0} night={horn ? 1 : 0} bare={ended} className="b-ship" />
      <p className="b-name">
        {/* The name is as wide as the time is long. */}
        <Link aria-current={on ? 'true' : undefined} style={nameStyle(name, ended ? 78 : widthOf(f.left))} href={`/v/${v.pda}`}>{name}</Link>
        <span>{PHASE_LABEL[f.phase]}, {f.kind === 'stock' ? 'US stock' : 'token'}</span>
      </p>
      <p className="b-time">
        <b>{ended ? day(end) : f.phase === 'active' ? stretchOf(f.left) : clock(f.left)}</b>
        <span>{ended ? `captain left at ${hour(end)}` : f.phase === 'active' ? `horn at ${moment(now + f.left, now)}` : horn && f.left > 0 ? 'captain unlocks' : 'captain can leave'}</span>
      </p>
      {!ended && (
        <>
          <p className="b-price">
            <i className="visually-hidden">Your price against the captain’s:</i>
            {f.gain !== null && <b>{percent(f.gain)}</b>}
            <span>{horn && f.gain !== null ? 'to the captain' : STAND_WORDS[f.stand]}</span>
          </p>
          <p className="b-exit" data-shut={(!horn && f.gate !== 'unknown' && !mayBoard(f.gate)) || undefined}>
            <i className="visually-hidden">If all left now:</i>
            {f.slippage !== null && <b>{exitText(f.slippage)}</b>}
            <span>{horn ? 'boarding is over' : <><i className="b-only-small">exit </i>{f.gate === 'unknown' ? 'not measured' : GATE_WORDS[f.gate]}</>}</span>
          </p>
        </>
      )}
      <p className="b-captain">
        <i className="visually-hidden">Captain:</i>
        <i className="b-only-small">{PHASE_LABEL[f.phase]}, </i>
        <b>{captainName(v)}</b>
        {v.isGenesis && <span>Genesis Captain (our team)</span>}
      </p>
    </li>
  );
}

/** The pier of the page: whether to board the first ship of the list, and the way to it. */
export function FeaturedVoyage({ voyage, now, tokens }: Props & { voyage: VoyageView }) {
  const f = factsOf(voyage, now, tokens);
  // One gate decides the heading, the gauges and the "Now" line, so they cannot disagree.
  const open = mayBoard(f.gate) || f.gate === 'unknown';
  // In the last minutes, or while the exit is over the limit, the server may still take passengers: neither word is true then.
  const status = open ? '✓ Boarding is open' : isBoardingOpen(voyage, now) ? null : '✕ Boarding is closed';
  const { title, why } = f.slippage === null && f.gate === 'unknown'
    ? { title: 'Way out not measured', why: 'Boarding is open, but what everyone leaving at once would lose has not been measured yet.' }
    : verdictOf({ ...f, headstart: voyage.headstartSecs, toHorn: f.phase === 'active' ? f.left : null });
  return (
    <>
      <p className="pier-ship"><b>{tokenName(voyage.mint, tokens)}</b><span>{countdown(voyage, now)}</span></p>
      <h2 className="title verdict">{title}</h2>
      <p className="why">{why}</p>
      {open && (f.gain !== null || f.slippage !== null) && (
        <div className="gauges">
          {f.gain !== null && <Gauge label="Your price against the captain’s" says={percent(f.gain)} parts={GAIN_PARTS} at={gainAt(f.gain, f.kind)} />}
          {f.slippage !== null && <Gauge label="Cost if all left now" says={exitText(f.slippage)} parts={EXIT_PARTS} at={exitAt(f.slippage)} />}
        </div>
      )}
      <Link href={`/v/${voyage.pda}`} className="slab go">Open the voyage</Link>
      <Lines
        rows={[
          ...(status ? [['Now', status] as [string, string]] : []),
          ['Captain', captainName(voyage)],
          ...(voyage.isGenesis ? [['Who', 'Genesis Captain (our team)'] as [string, string]] : []),
        ]}
      />
      <p className="aside-note small"><a className="link" href="#limits">What the lock does not guarantee</a></p>
    </>
  );
}
