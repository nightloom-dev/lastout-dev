import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import LaunchPage from '../../app/(trade)/launch/page';
import { TOKENS_PATH } from '../shared/market';

vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => ({ publicKey: null }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/launch' }));
// Only the market has answered: the counters in the frame are still loading.
vi.mock('../shared/use-load', () => ({
  useLoad: (path: string) => ({
    data: path === TOKENS_PATH ? [{ mint: 'first-mint', symbol: 'FIRST' }, { mint: 'named-mint', symbol: 'NAMED' }] : undefined,
    error: '', loadedAt: 0, retry: () => {},
  }),
}));

const open = async (mint?: string | string[]) => renderToStaticMarkup(await LaunchPage({ searchParams: Promise.resolve({ mint }) }));

describe('a link to the launch screen with a token', () => {
  it('chooses the token it names', async () => {
    const html = await open('named-mint');
    expect(html).toMatch(/role="combobox"[^>]*value="NAMED"/);
    expect(html).toContain('Token address: named-mint');
  });

  it.each([undefined, 'unlisted-mint', ['named-mint', 'first-mint']])('chooses nothing for %s', async (mint) => {
    const html = await open(mint);
    expect(html).toMatch(/role="combobox"[^>]*value=""/);
    expect(html).not.toContain('Token address');
  });
});
