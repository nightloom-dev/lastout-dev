import { EventEmitter } from 'node:events';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { onRefusal, WalletButton, WalletMenu, Wallets } from './wallet-menu';

// The wallet extension, the session on the server and the address bar are outside the menu.
const outside = vi.hoisted(() => ({ wallet: {} as Record<string, unknown>, me: undefined as unknown }));
vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => outside.wallet }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('../shared/wallet', () => ({ useSession: () => ({ me: outside.me }), SignIn: () => <button type="button">Sign in</button> }));

const phantom = { adapter: { name: 'Phantom', icon: 'data:image/png;base64,AA==' }, readyState: 'Installed' };
const mobile = { adapter: { name: 'Mobile Wallet Adapter', icon: 'https://example.com/icon.png' }, readyState: 'Loadable' };
const publicKey = { toBase58: () => '7xKpAbCdEfGhJkLmNoPqRsTuVwXyZ123456789f9fQ2' };
const wallets = (what = '') => renderToStaticMarkup(<Wallets what={what} />);

beforeEach(() => {
  outside.wallet = { wallets: [phantom, mobile], wallet: null, publicKey: null, connecting: false };
  outside.me = null;
});

describe('the wallet button', () => {
  it('is called the same however short it is written', () => {
    expect(renderToStaticMarkup(<WalletButton short />)).toMatch(/aria-label="Connect wallet" aria-expanded="false"[^>]*>Connect</);
    expect(renderToStaticMarkup(<WalletMenu />)).toMatch(/aria-label="Connect wallet"[^>]*>Connect wallet</);
  });

  it('shows the ends of the address once the wallet is connected, and waits while it is asked', () => {
    outside.wallet.connecting = true;
    expect(renderToStaticMarkup(<WalletButton />)).toContain('disabled');
    Object.assign(outside.wallet, { connecting: false, publicKey });
    const html = renderToStaticMarkup(<WalletButton />);
    expect(html).toContain('Wallet </span>7xKp');
    expect(html).not.toMatch(/disabled|Connect/);
  });
});

describe('the choice of a wallet', () => {
  it('says what the wallet is for and where each one is', () => {
    const html = wallets('to board');
    expect(html).toContain('>Connect a wallet to board</h2>');
    expect(html).toContain('<b>Phantom</b><span>In this browser</span>');
    expect(html).toContain('<b>Mobile Wallet Adapter</b><span>On this phone</span>');
    expect(html).toContain('Not now');
  });

  it('draws only pictures that came with the wallet', () => {
    expect(wallets().match(/<img/g)).toHaveLength(1);
    expect(wallets()).not.toContain('example.com');
  });

  it('marks the wallet that has to answer and holds the others back', () => {
    Object.assign(outside.wallet, { connecting: true, wallet: phantom });
    expect(wallets()).toContain('<b>Phantom</b><span>Answer in the wallet</span>');
    expect(wallets().match(/disabled=""/g)).toHaveLength(2);
  });

  it('says which wallets to install when there is none', () => {
    outside.wallet.wallets = [];
    expect(wallets()).toContain('No Solana wallet found. Install Phantom, Solflare or Backpack.');
  });

  it('offers a connected guest to sign in, and a member to sign out', () => {
    outside.wallet.publicKey = publicKey;
    expect(wallets()).toMatch(/Sign in<.*Disconnect</);
    outside.me = { wallet: '7xKp' };
    expect(wallets()).toMatch(/Sign out<.*Disconnect</);
    outside.me = undefined;
    expect(wallets()).toContain('Checking whether you are signed in.');
    expect(wallets()).not.toMatch(/Sign (in|out)</);
  });
});

describe('a wallet that did not connect', () => {
  const listen = () => {
    const adapter = Object.assign(new EventEmitter(), { connected: false });
    const refused = vi.fn();
    const stop = onRefusal(adapter as unknown as Parameters<typeof onRefusal>[0], refused);
    const fail = (name: string) => adapter.emit('error', Object.assign(new Error('User rejected'), { name }));
    return { adapter, refused, stop, fail };
  };

  it('is told from one that connected and then refused to sign or was disconnected', () => {
    const { adapter, refused, fail } = listen();
    adapter.connected = true;
    for (const name of ['WalletSignMessageError', 'WalletSignTransactionError', 'WalletConnectionError']) fail(name);
    adapter.connected = false;
    for (const name of ['WalletDisconnectedError', 'WalletDisconnectionError']) fail(name);
    expect(refused).not.toHaveBeenCalled();
  });

  it('is reported when it refused to connect or gave no account, until the panel is closed', () => {
    const { adapter, refused, stop, fail } = listen();
    fail('WalletConnectionError');
    fail('WalletAccountError');
    expect(refused).toHaveBeenCalledTimes(2);
    stop();
    expect(adapter.listenerCount('error')).toBe(0);
  });
});
