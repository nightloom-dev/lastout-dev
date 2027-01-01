import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MeScreen } from './me-screen';
import type { EarningsView } from './view';

// The wallet, the session on the server and our own routes are outside the screen.
const outside = vi.hoisted(() => ({ me: null as unknown, load: {} as Record<string, unknown>, desk: true }));
vi.mock('next/navigation', () => ({ usePathname: () => '/me' }));
vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => ({ publicKey: null, wallets: [] }) }));
vi.mock('../shared/wallet', () => ({ useSession: () => ({ me: outside.me }), SignIn: () => <button type="button">Sign in</button> }));
vi.mock('../shared/use-load', () => ({
  useLoad: (path: string | null) => ({ error: '', loadedAt: 0, retry: () => {}, ...(path === '/api/me/earnings' ? outside.load : {}) }),
}));
vi.mock('../shared/dazzle/ui/hooks', async (original) => ({ ...await original<object>(), useDesk: () => outside.desk, useSide: () => outside.desk }));

const earnings = (over: Partial<EarningsView> = {}): EarningsView => ({
  balance: '42680000', payouts: [], cards: [{ id: 'c', type: 'online', last4: '4242', minimum: '5000000' }],
  shares: [{ signature: 'Sig1xxxxxxxxabcd', amount: '8005', fee: '10007', pda: 'PdaOne', at: '2027-01-01T10:00:00.000Z' }], ...over,
});
const show = (load: Record<string, unknown>) => {
  outside.load = load;
  return renderToStaticMarkup(<MeScreen><p>settings</p></MeScreen>);
};
beforeEach(() => Object.assign(outside, { me: { wallet: '7xKpAbCdEfGh9fQ2' }, desk: true }));

describe('the earnings of a captain', () => {
  it('asks a guest for the wallet and shows nothing of a captain', () => {
    outside.me = null;
    const html = show({ data: earnings() });
    expect(html).toContain('Connect the wallet you launch voyages with');
    expect(html).toContain('>Sign in</button>');
    expect(html).not.toMatch(/\$42\.68|settings|Sign out/);
  });

  it('keeps the share with all its digits and the button with the digits of the card', () => {
    const html = show({ data: earnings() });
    expect(html).toMatch(/aria-label="Balance".*\$42\.68.*>Pay out to virtual card •••• 4242<\/button>/);
    expect(html).toMatch(/80% of the \$0\.010007 fee.*\$0\.008005/);
    expect(html).toContain('data-state="live"');
  });

  it('says how much is missing, and keeps the button off below the minimum and while a payout is open', () => {
    const off = /disabled=""[^>]*>Pay out to/;
    expect(show({ data: earnings({ balance: '2004321' }) })).toMatch(off);
    expect(show({ data: earnings({ balance: '2004321' }) })).toContain('$2.99 more to the next payout of $5.00');
    const payouts: EarningsView['payouts'] = [{ id: 'p', amount: '5000000', status: 'no_funds', at: '2027-01-01T10:00:00.000Z' }];
    expect(show({ data: earnings({ payouts }) })).toMatch(/disabled=""[^>]*>Payout on its way/);
  });

  it('shows a card that waits for its first top-up as not switched on, and no card as not issued', () => {
    const cards: EarningsView['cards'] = [{ id: 'c', type: 'standard', last4: null, minimum: '10000000' }];
    expect(show({ data: earnings({ cards }) })).toContain('data-state="waiting"');
    const none = show({ data: earnings({ cards: [] }) });
    expect(none).toContain('data-state="blank"');
    expect(none).toMatch(/href="\/cards">Open the card hub/);
  });

  it('tells loading, empty, failed and old numbers apart', () => {
    expect(show({})).toMatch(/aria-label="Balance".*Loading…/);
    expect(show({ data: earnings({ shares: [] }) })).toContain('Nothing yet');
    const failed = show({ error: 'No answer.' });
    expect(failed).toMatch(/role="alert"[^>]*>No answer\..*Retry/);
    expect(failed).not.toMatch(/aria-label="Balance".*(Loading…|\$0\.00)/);
    expect(show({ data: earnings(), error: 'No answer.', loadedAt: Date.UTC(2027, 0, 1, 10) })).toMatch(/\$42\.68.*No answer\. The numbers may be old\..*Showing data from /);
  });

  it('shows the newest eight shares and says how many there are', () => {
    const [share] = earnings().shares;
    const html = show({ data: earnings({ shares: Array.from({ length: 12 }, (_, i) => ({ ...share!, signature: `Sig${i}xxxxxxxxabcd` })) }) });
    expect(html.match(/80% of the/g)).toHaveLength(8);
    expect(html).toContain('Show all 12');
  });
});
