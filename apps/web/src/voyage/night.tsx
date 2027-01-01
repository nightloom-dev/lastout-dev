'use client';

import { APP_NAME, type VoyagePhase, type VoyageView } from '@lastout/core';
import { useEffect, useRef } from 'react';
import { Clock } from '../shared/dazzle/ui/Clock';
import { clock, price, short } from '../shared/dazzle/words';
import { lockEnd, tabTitle, type crewOf } from './scene';

export type Part = 'captain' | 'aboard' | 'ashore' | 'guest';

const GOES_FIRST: Record<Part, string> = {
  captain: 'Your crew goes first', aboard: 'You go first', ashore: 'You went first', guest: 'The crew goes first',
};

/** The clock as large as the page, and who goes first. */
export function NightHead({ voyage, phase, part, now }: { voyage: VoyageView; phase: VoyagePhase; part: Part; now: () => number }) {
  return (
    <>
      {/* The same countdown stands in words in the lock below, where it is read aloud. */}
      <div aria-hidden="true"><Clock until={lockEnd(voyage)} total={voyage.headstartSecs * 1000} now={now} className="horn-clock" /></div>
      <h1 className="title">{phase === 'closed' ? 'The captain left last' : phase === 'unlocked' ? 'The lock is open' : GOES_FIRST[part]}</h1>
    </>
  );
}

/** How many are still aboard, and the first ones to have left. */
export function NightCrew({ voyage, phase, crew, name, me }: {
  voyage: VoyageView; phase: VoyagePhase; crew: ReturnType<typeof crewOf>; name: string; me?: string;
}) {
  return (
    <>
      {phase === 'unlocked' && <p className="lead">The captain can sell from now on.</p>}
      <p className="horn-left">
        {crew.aboard ? <><b>{crew.left} of {crew.aboard}</b> still aboard {name}</> : `Nobody was aboard ${name} at the horn`}
      </p>
      {crew.exits.length > 0 && (
        <ol className="exits">
          {crew.exits.slice(0, 4).map((e) => (
            <li key={e.wallet}>
              {/* By the clock above: the sooner they went, the more was left on it. */}
              <time>{clock(lockEnd(voyage) - e.at)}</time>
              <span>{e.wallet === me ? 'you' : short(e.wallet)} left{e.price !== null && ` at ${price(e.price)}`}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/**
 * Puts the countdown in the title of a page and takes it out again. A title written by anyone else in the meantime, such as
 * the page opened next, is the one that stays.
 */
export function titleClock(page: { title: string }) {
  let before = '';
  let ours: string | undefined;
  return {
    show(text: string) {
      if (page.title !== ours) before = page.title;
      page.title = text;
      // Read back: the browser tidies the spaces in a title.
      ours = page.title;
    },
    stop() {
      if (page.title === ours) page.title = before;
      ours = undefined;
    },
  };
}

/** The countdown in the title of the tab. `left` is undefined while no clock runs; then the title is what it was. */
export function useTabClock(name: string, left: number | undefined) {
  const title = useRef<ReturnType<typeof titleClock>>(undefined);
  const on = left !== undefined;
  useEffect(() => {
    if (!on) return;
    const own = titleClock(document);
    title.current = own;
    return () => own.stop();
  }, [on]);
  useEffect(() => {
    if (left !== undefined) title.current?.show(tabTitle(name, left, APP_NAME));
  }, [name, left]);
}
