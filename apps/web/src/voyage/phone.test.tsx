import type { VoyageView } from '@lastout/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenInPhantom } from './phantom-link';
import { TradePanel } from './trade-panel';
import { VoyageScreen } from './voyage-screen';

const now = Date.parse('2027-01-02T12:00:00.000Z');
const at = (secs: number) => new Date(now + secs * 1000).toISOString();
const voyage: VoyageView = {
  pda: 'PdaOne', voyageId: '1', captain: 'Capta1n', captainHandle: null, isGenesis: false, mint: 'Mint', mode: 'blitz',
  initialAmount: '1', totalStaked: '1', headstartSecs: 60, createdAt: at(-600), maxExpiryAt: at(3660), hornAt: null,
  autoHornAt: at(3600), closedAt: null, entryPrice: null, impactBps: null, boardingOpen: true,
};

// The wallet extension and our own server are outside the screen.
const page = vi.hoisted(() => ({ voyage: undefined as unknown }));
vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => ({ publicKey: null, wallets: [] }) }));
vi.mock('../shared/use-load', () => ({
  useLoad: (path: string) => ({
    data: path.startsWith('/api/voyages/') ? { voyage: page.voyage, trades: [], skew: 0 } : undefined,
    error: '', stale: false, loadedAt: 0, retry: () => {},
  }),
}));

beforeEach(() => vi.useFakeTimers({ now }));
afterEach(() => vi.useRealTimers());

describe('the link into the wallet', () => {
  const url = 'https://lastout.example/v/Pda?from=a b&x=1';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1';
  const android = 'Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Mobile Safari/537.36';
  const link = (userAgent: string, ...states: string[]) =>
    renderToStaticMarkup(<OpenInPhantom url={url} userAgent={userAgent} wallets={states.map((readyState) => ({ readyState }))} />);

  it('opens the current page inside Phantom, with the page and the site escaped', () => {
    for (const phone of [iphone, android]) {
      expect(link(phone)).toContain(
        'href="https://phantom.app/ul/browse/https%3A%2F%2Flastout.example%2Fv%2FPda%3Ffrom%3Da%20b%26x%3D1?ref=https%3A%2F%2Flastout.example"',
      );
    }
    expect(link(android, 'Loadable')).toContain('Open in Phantom');
  });

  it('is not shown inside a wallet or on a computer', () => {
    expect(link(iphone, 'Installed')).toBe('');
    expect(link(android, 'Loadable', 'Installed')).toBe('');
    expect(link('Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36')).toBe('');
  });
});

describe('the exit on a phone', () => {
  const titles = (seen: VoyageView) => {
    page.voyage = seen;
    const html = renderToStaticMarkup(<VoyageScreen pda="PdaOne" />);
    return ['Lock', 'Board or leave', 'Chart'].sort((a, b) => html.indexOf(`aria-label="${a}"`) - html.indexOf(`aria-label="${b}"`));
  };

  it('moves above the lock and the chart once the horn has sounded', () => {
    expect(titles(voyage)).toEqual(['Lock', 'Board or leave', 'Chart']);
    expect(titles({ ...voyage, hornAt: at(-5) })).toEqual(['Board or leave', 'Lock', 'Chart']);
  });

  it('starts the panel with the time left and Evacuate after the horn', () => {
    const panel = (leaving: boolean) => renderToStaticMarkup(
      <TradePanel
        voyage={voyage} mint={{ address: 'Mint', program: 'Token', decimals: 6, multiplier: 1 }} trades={[]}
        open={!leaving} leaving={leaving} unlock="Captain unlocks in 0m 55s" changed={() => {}}
      />,
    );
    const after = panel(true);
    expect(after.indexOf('Captain unlocks in 0m 55s')).toBeGreaterThan(-1);
    expect(after.indexOf('Captain unlocks in')).toBeLessThan(after.indexOf('>Evacuate<'));
    expect(after.indexOf('>Evacuate<')).toBeLessThan(after.indexOf('Amount, USDC'));
    expect(after.match(/>Evacuate</g)).toHaveLength(1);
    const before = panel(false);
    expect(before).not.toContain('Captain unlocks in');
    expect(before.indexOf('>Evacuate<')).toBeGreaterThan(before.indexOf('>Board<'));
  });
});
