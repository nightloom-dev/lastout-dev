import type { VoyageView } from '@lastout/core';
import { useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Wall } from '../shared/dazzle/ui/Wall';
import { betray, type Betrayal } from './betrayal';
import { actFor, BetrayalReceipt, BetrayalWord, follow, useBetrayal, type Act } from './betrayal-panel';
import { loadReplay } from './replay';
import { REPLAY_NOTE, ReplayLog, useReplay } from './replay-panel';

// Only what is read from the network. Each test says when it arrives.
vi.mock('./betrayal', async (real) => ({ ...await real<object>(), betray: vi.fn() }));
vi.mock('./replay', async (real) => ({ ...await real<object>(), loadReplay: vi.fn() }));

const refused: Betrayal = {
  program: 'Program', voyage: 'Voyage', code: 'PassengersAboard', logs: ['Program log: refused'], at: '2027-01-02T12:00:00.000Z', recorded: false,
};
const press = { onClose: () => {}, onAgain: () => {} };
const receipt = (act: Act, result: Betrayal | null = refused, error = '') =>
  renderToStaticMarkup(<BetrayalReceipt act={act} result={result} error={error} screen="Voyage" {...press} />);

describe('the acts of the demonstration', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('goes from the pull to the receipt even when the stage never says that the hull has shut', () => {
    const seen: Act[] = [];
    const show = (act: Act) => { seen.push(act); follow(act, show); };
    show('pulling');
    vi.advanceTimersByTime(1599);
    expect(seen).toEqual(['pulling']);
    vi.runAllTimers();
    expect(seen).toEqual(['pulling', 'shut', 'closing', 'told']);
  });

  it('stays closed once it is closed half way', () => {
    const show = vi.fn();
    follow('shut', show)();
    vi.runAllTimers();
    expect(show).not.toHaveBeenCalled();
  });

  it.each(['none', 'asking', 'told'] as const)('waits for nothing in "%s"', (act) => {
    follow(act, vi.fn());
    expect(vi.getTimerCount()).toBe(0);
  });

  it('plays the word only for the refusal itself, and never at night', () => {
    expect(actFor(refused, false)).toBe('pulling');
    expect(actFor(refused, true)).toBe('told');
    expect(actFor({ ...refused, code: 'AccountNotFound' }, false)).toBe('told');
    expect(actFor(null, false)).toBe('told');
  });
});

describe('the word', () => {
  it('is on the picture from the slam until its stripes have closed', () => {
    const drawn = (['none', 'asking', 'pulling', 'shut', 'closing', 'told'] as const)
      .filter((act) => renderToStaticMarkup(<BetrayalWord act={act} />) !== '');
    expect(drawn).toEqual(['shut', 'closing']);
  });

  it('is a picture for the eyes, marked while it leaves', () => {
    const wall = (closing: boolean) => renderToStaticMarkup(<Wall className="wall" splits={[['ABOARD']]} closing={closing} />);
    expect(wall(false)).toContain('aria-hidden="true"');
    expect(wall(false)).not.toContain('data-closing');
    expect(wall(true)).toContain('data-closing="true"');
  });
});

describe('the receipt', () => {
  it('says that the network is being asked, and nothing before the word has gone', () => {
    expect(receipt('asking')).toContain('Simulating…');
    expect(receipt('pulling')).toBe('');
    expect(receipt('shut')).toBe('');
  });

  it('tells the answer with the log of the network, and can be closed or repeated', () => {
    const html = receipt('told');
    for (const text of ['role="alert"', 'The program refused the captain: PassengersAboard', 'Program log: refused', '>Close<', '>Try again<']) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain('Recorded');
  });

  it('offers no empty log', () => {
    expect(receipt('told', { ...refused, logs: [] })).not.toContain('What the network answered');
  });

  it('tells a failure and the lack of a voyage apart', () => {
    expect(receipt('told', null, 'The node is busy.')).toContain('⚠ The node is busy.');
    expect(receipt('told', null)).toContain('No voyage can be simulated right now');
  });
});

describe('the replay', () => {
  const steps = [
    { at: '2027-01-02T10:00:00.000Z', phase: null, text: 'The captain bought' },
    { at: '2027-01-02T11:00:00.000Z', phase: 'horn' as const, text: 'The horn sounded' },
  ];
  const log = (part: Partial<Parameters<typeof ReplayLog>[0]>) => renderToStaticMarkup(<ReplayLog busy={false} error="" shown={0} {...press} {...part} />);

  it('shows nothing until it is asked for, then that it is being read', () => {
    expect(log({})).toBe('');
    expect(log({ busy: true })).toContain('Loading…');
  });

  it('is labelled as recorded from the first step, and shows only the steps played so far', () => {
    const html = log({ steps, shown: 1 });
    for (const text of ['Recorded', REPLAY_NOTE, 'Before the lock', 'The captain bought']) expect(html).toContain(text);
    expect(html).not.toContain('The horn sounded');
    expect(log({ steps, shown: 2 })).toContain('data-phase="horn"');
  });

  it('says when no voyage has finished or the reading failed', () => {
    expect(log({ steps: null })).toContain('No voyage of our team has finished yet.');
    expect(log({ error: 'No connection.' })).toContain('⚠ No connection.');
  });
});

describe('the horn while a proof is open', () => {
  const steps = [{ at: '2027-01-02T10:00:00.000Z', phase: null, text: 'The captain bought' }];
  const voyage = {} as VoyageView;
  /** Answers when it is told to, without waiting for a promise: a render on the server waits for none. */
  const reading = () => {
    let give: (what: unknown) => void = () => {};
    return { then: (ok: typeof give) => { give = ok; }, give: (what: unknown) => give(what) };
  };

  /** Plays the moments one after another, each in its own pass of the render, and returns what is on the page at the end. */
  function page(moments: ('press' | 'answer' | 'horn')[], answer = () => {}) {
    function Page() {
      const [at, setAt] = useState(0);
      const [calm, setCalm] = useState(false);
      const replay = useReplay(calm);
      const betrayal = useBetrayal(calm, () => {});
      const moment = moments[at];
      if (moment) {
        setAt(at + 1);
        if (moment === 'press') { replay.run(voyage); betrayal.run(voyage, 0); }
        if (moment === 'answer') answer();
        if (moment === 'horn') setCalm(true);
      }
      return <><ReplayLog {...replay} {...press} /><BetrayalReceipt {...betrayal} {...press} screen="Voyage" /></>;
    }
    return renderToStaticMarkup(<Page />);
  }

  const replayed = (moments: Parameters<typeof page>[0]) => {
    const read = reading();
    vi.mocked(loadReplay).mockReturnValue(read as never);
    vi.mocked(betray).mockReturnValue(reading() as never);
    return page(moments, () => read.give(steps));
  };

  it('closes the replay and the question to the network', () => {
    expect(replayed(['press'])).toContain('Loading…');
    expect(replayed(['press'])).toContain('Simulating…');
    expect(replayed(['press', 'answer'])).toContain('Recorded');
    expect(replayed(['press', 'answer', 'horn'])).toBe('');
  });

  it('does not open a replay that was still being read', () => {
    expect(replayed(['press', 'horn', 'answer'])).toBe('');
  });

  it('lets a replay be opened at night', () => {
    expect(replayed(['horn', 'press', 'answer'])).toContain('Recorded');
  });
});
