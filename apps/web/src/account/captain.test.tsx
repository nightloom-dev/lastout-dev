import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptainProfile } from './captains';
import { CaptainScreen } from './captains-screen';
import type { VoyageLog } from './metrics';

const shown = vi.hoisted(() => ({ captain: undefined as unknown, error: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/c/@ahab' }));
vi.mock('../shared/wallet', () => ({ useSession: () => ({ me: null }) }));
vi.mock('../shared/wallet-menu', () => ({ WalletButton: () => null, Wallets: () => null }));
vi.mock('../shared/use-load', () => ({
  useLoad: (path: string) => ({ data: path.startsWith('/api/captains/') ? shown.captain : undefined, error: shown.error, loadedAt: 0, retry: vi.fn() }),
}));

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const voyage = (pda: string, rest: Partial<VoyageLog> = {}): VoyageLog =>
  ({ pda, mint: MINT, mode: 'blitz', phase: 'closed', createdAt: '2026-12-20T10:00:00Z', crew: 4, crewRoiPercent: 2.5, exit: 'clean', skinPercent: null, ...rest });
const ahab: CaptainProfile = {
  wallet: '7xKpQ1111111111111111111111111111111111t9fQ2', handle: 'ahab', isGenesis: false, place: 1, isNew: false, closedVoyages: 3, crewRoiPercent: 4.02,
  cleanExitPercent: 50, verifiedExits: 2, voyages: [voyage('a'), voyage('b', { exit: 'not_clean' }), voyage('c', { exit: 'unverified' })], unlocked: [],
};
const html = () => renderToStaticMarkup(<CaptainScreen handle="ahab" />);
beforeEach(() => { Object.assign(shown, { captain: ahab, error: '' }); });

describe('the page of a captain', () => {
  it('counts only verified exits', () => {
    expect(html()).toContain('They got the better price in <b>1 of 2</b>.');
    expect(html()).toContain('Unverified: no sale to compare');
  });

  it('offers no ship once the horn has sounded', () => {
    shown.captain = { ...ahab, voyages: [voyage('d', { phase: 'horn', exit: null })] };
    expect(html()).toContain('The horn has sounded on their ships.');
    shown.captain = { ...ahab, voyages: [voyage('d', { phase: 'active', exit: null })] };
    expect(html()).toMatch(/class="slab go calm-go" href="\/v\/d"/);
  });

  it('warns about what the captain holds outside the lock, known or not', () => {
    shown.captain = { ...ahab, unlocked: [{ mint: MINT, amount: '12.5' }, { mint: MINT, amount: null }] };
    expect(html()).toContain('12.5 DezX…B263</b> outside the lock.');
    expect(html()).toContain('The captain’s wallet could not be read now');
  });

  it('says what went wrong and leads to the others', () => {
    Object.assign(shown, { captain: undefined, error: 'There is no such captain.' });
    expect(html()).toContain('There is no such captain.');
    expect(html()).toContain('href="/captains">All captains</a>');
  });
});
