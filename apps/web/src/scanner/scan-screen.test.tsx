import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ScanScreen } from './scan-screen';

// The address bar and the wallet extension are outside the screen.
vi.mock('next/navigation', () => ({ usePathname: () => '/scan', useRouter: () => ({ push: () => {} }) }));
vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => ({ publicKey: null, wallets: [] }) }));

const main = (html: string) => /<main>.*<\/main>/.exec(html)![0];

describe('the scanner', () => {
  it('asks for an address on the pier and needs no wallet', () => {
    const html = renderToStaticMarkup(<ScanScreen />);
    expect(html).toMatch(/<aside[^>]*aria-label="Check a wallet".*<label for="wallet">Solana wallet<\/label><input id="wallet".*type="submit"[^>]*>Scan</);
    expect(main(html)).toContain('See how fast a wallet leaves its positions');
    expect(main(html)).not.toMatch(/role="(status|alert)"/);
  });

  it('reads the chain for an address, keeps it in the field, and refuses what is not one', () => {
    const wallet = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const html = renderToStaticMarkup(<ScanScreen wallet={wallet} />);
    expect(html).toContain(`value="${wallet}"`);
    expect(main(html)).toMatch(/role="status"[^>]*>Reading the chain…/);
    const wrong = main(renderToStaticMarkup(<ScanScreen wallet="abc" />));
    expect(wrong).toMatch(/role="alert"[^>]*>This is not a Solana address/);
    expect(wrong).not.toContain('Reading the chain');
  });
});
