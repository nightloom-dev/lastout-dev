import { describe, expect, it, vi } from 'vitest';
import type { CaptainView } from './captains';
import { shipToSee, sortCaptains } from './deck-screen';
import type { VoyageLog } from './metrics';

vi.mock('next/navigation', () => ({ usePathname: () => '/captains' }));

const voyage = (pda: string, phase: VoyageLog['phase']) => ({ pda, phase, exit: null, crew: 1 }) as VoyageLog;
const captain = (wallet: string, rest: Partial<CaptainView> = {}) =>
  ({ wallet, isNew: false, cleanExitPercent: null, voyages: [], ...rest }) as unknown as CaptainView;
const names = (list: CaptainView[]) => list.map((c) => c.wallet);

describe('the order of captains', () => {
  const list = [captain('a', { cleanExitPercent: 50 }), captain('b'), captain('c', { cleanExitPercent: 90 }), captain('new', { isNew: true, cleanExitPercent: 100 })];

  it('is that of the server until another one is chosen', () => expect(names(sortCaptains(list, 'made'))).toEqual(['a', 'b', 'c', 'new']));
  it('never lifts a new captain over one with enough voyages', () => expect(names(sortCaptains(list, 'clean'))).toEqual(['c', 'a', 'b', 'new']));
});

describe('the ship to begin with', () => {
  const fresh = captain('new', { isNew: true, voyages: [voyage('n1', 'active')] });
  const known = captain('known', { voyages: [voyage('k0', 'closed'), voyage('k1', 'horn'), voyage('k2', 'active')] });

  it('is one before its horn, of a captain who can be judged', () => expect(shipToSee([fresh, known])?.ship.pda).toBe('k2'));
  it('is of a new captain when there is nobody else', () => expect(shipToSee([fresh])?.ship.pda).toBe('n1'));
  it('is never your own', () => expect(shipToSee([known], 'known')).toBeUndefined());
});
