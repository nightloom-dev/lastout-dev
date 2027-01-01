import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Wall } from '../shared/dazzle/ui/Wall';
import type { Betrayal } from './betrayal';
import { actFor, BetrayalReceipt, BetrayalWord, follow, type Act } from './betrayal-panel';
import { REPLAY_NOTE, ReplayLog } from './replay-panel';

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
