import { test as base } from '@playwright/test';
import { VersionedTransaction } from '@solana/web3.js';
import { createPrivateKey, randomInt, sign } from 'node:crypto';
import { TEST_WALLET } from './stand';

declare global {
  interface Window {
    testWallet: { prompts: number };
    signTestTransaction(bytes: number[]): Promise<number[]>;
    signTestMessage(bytes: number[]): Promise<number[]>;
  }
}

const DER_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const privateKey = createPrivateKey({ key: Buffer.concat([DER_PREFIX, TEST_WALLET.secretKey.subarray(0, 32)]), format: 'der', type: 'pkcs8' });

/** Runs in the page before its scripts: a wallet of the Wallet Standard that approves every prompt and counts them. */
function installWallet({ address, publicKey }: { address: string; publicKey: number[] }): void {
  window.testWallet = { prompts: 0 };
  const chains = ['solana:mainnet'] as const;
  const account = { address, publicKey: new Uint8Array(publicKey), chains, features: ['solana:signTransaction', 'solana:signMessage'] };
  const wallet = {
    version: '1.0.0', name: 'Test Wallet', icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=', chains,
    accounts: [] as (typeof account)[],
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: (wallet.accounts = [account]) }) },
      'standard:disconnect': { version: '1.0.0', disconnect: async () => void (wallet.accounts = []) },
      'standard:events': { version: '1.0.0', on: () => () => {} },
      // One call is one prompt, however many transactions it carries.
      'solana:signTransaction': {
        version: '1.0.0', supportedTransactionVersions: ['legacy', 0],
        signTransaction: async (...inputs: { transaction: Uint8Array }[]) => {
          window.testWallet.prompts += 1;
          return Promise.all(inputs.map(async ({ transaction }) => ({ signedTransaction: new Uint8Array(await window.signTestTransaction([...transaction])) })));
        },
      },
      'solana:signMessage': {
        version: '1.0.0',
        signMessage: async (...inputs: { message: Uint8Array }[]) => {
          window.testWallet.prompts += 1;
          return Promise.all(inputs.map(async ({ message }) => ({ signedMessage: message, signature: new Uint8Array(await window.signTestMessage([...message])) })));
        },
      },
    },
  };
  const register = (api: { register(w: typeof wallet): void }) => api.register(wallet);
  window.addEventListener('wallet-standard:app-ready', (e) => register((e as CustomEvent).detail));
  window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }));
}

/** `test` for a scenario with a wallet. Each scenario is a visitor with an address of its own: the site limits requests by it. */
export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use) => {
    await use({ ...extraHTTPHeaders, 'fly-client-ip': `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}` });
  },
  context: async ({ context }, use) => {
    await context.exposeFunction('signTestTransaction', (bytes: number[]) => {
      const tx = VersionedTransaction.deserialize(Uint8Array.from(bytes));
      tx.sign([TEST_WALLET]);
      return [...tx.serialize()];
    });
    await context.exposeFunction('signTestMessage', (bytes: number[]) => [...sign(null, Uint8Array.from(bytes), privateKey)]);
    await context.addInitScript(installWallet, { address: TEST_WALLET.publicKey.toBase58(), publicKey: [...TEST_WALLET.publicKey.toBytes()] });
    await use(context);
  },
});
