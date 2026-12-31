import { MICRO_USDC, USDC_MINT, type VoyageView } from '@lastout/core';
import { tokenAddress } from '@lastout/core/program';
import idl from '../../packages/core/src/idl.json' with { type: 'json' };
import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { genesis } from '../genesis';
import { smoke } from '../smoke';
import { createCaptain, readKey, stake, type Node } from './captain';

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const mint = Keypair.generate().publicKey.toBase58();
const programId = Keypair.generate().publicKey;
const usdc = 10n * MICRO_USDC;
const NOW = new Date('2026-12-20T12:00:00Z');

/**
 * A site and a node in memory. The node tells our instructions apart by the discriminators of the program and refuses
 * an early `withdraw` the way the program does.
 */
function world({ balance = 0n, spends = usdc, purchaseErr = null as object | null, voyages = [] as Partial<VoyageView>[] } = {}) {
  const key = Keypair.generate();
  const sent: string[] = [];
  const usdcAccount = tokenAddress(key.publicKey, new PublicKey(USDC_MINT), TOKEN_PROGRAM).toBase58();
  const walletUsdc = 600n * MICRO_USDC;
  const tokenData = (amount: bigint) => {
    const data = Buffer.alloc(165);
    data.writeBigUInt64LE(amount, 64);
    return data;
  };
  const posted: string[] = [];
  const lines: string[] = [];
  let unlockAt = Infinity;
  const nameOf = (tx: VersionedTransaction) => {
    const data = Buffer.from(tx.message.compiledInstructions[0]!.data);
    return idl.instructions.find((i) => data.subarray(0, 8).equals(Buffer.from(i.discriminator)))?.name ?? 'purchase';
  };
  const node = {
    getAccountInfo: async (address: PublicKey) => {
      if (address.toBase58() === mint) return { owner: TOKEN_PROGRAM };
      if (address.toBase58() === usdcAccount) return { data: tokenData(walletUsdc) };
      return balance ? { data: tokenData(balance) } : null;
    },
    getLatestBlockhash: async () => ({ blockhash: PublicKey.default.toBase58(), lastValidBlockHeight: 1 }),
    simulateTransaction: async (tx: VersionedTransaction) => {
      if (nameOf(tx) === 'purchase') {
        const after = { data: [tokenData(walletUsdc - spends).toString('base64'), 'base64'] };
        return { value: { err: purchaseErr, accounts: [after] } };
      }
      return { value: { err: Date.now() < unlockAt ? { InstructionError: [0, { Custom: 6000 }] } : null } };
    },
    sendRawTransaction: async (bytes: Uint8Array) => {
      const name = nameOf(VersionedTransaction.deserialize(bytes));
      if (name === 'sound_horn') unlockAt = Date.now() + 60_000;
      if (name === 'withdraw' && unlockAt !== Infinity && Date.now() < unlockAt) throw new Error('PassengersAboard');
      sent.push(name);
      return `sig-${sent.length}`;
    },
    confirmTransaction: async () => ({ value: { err: null } }),
  } as unknown as Node;

  const purchase = new VersionedTransaction(new TransactionMessage({
    payerKey: key.publicKey,
    recentBlockhash: PublicKey.default.toBase58(),
    instructions: [SystemProgram.transfer({ fromPubkey: key.publicKey, toPubkey: programId, lamports: 1 })],
  }).compileToV0Message());
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (init?.method === 'POST') posted.push(path);
    if (path === '/api/voyages') {
      return Response.json({ chainTime: NOW.toISOString(), voyages: voyages.map((v) => ({ captain: key.publicKey.toBase58(), mint, ...v })) });
    }
    if (path === '/api/trade/quote') return Response.json({ minAmountOut: '1000' });
    if (path === '/api/trade/build') {
      return Response.json({ transaction: Buffer.from(purchase.serialize()).toString('base64'), fingerprint: 'f', quote: { minAmountOut: '990' } });
    }
    return Response.json({ signature: 'buy' });
  });
  const captain = createCaptain({ node, key, programId, site: 'https://site.test', log: (line) => lines.push(line) });
  return { captain, key, sent, posted, output: () => lines.join('\n') };
}

const voyage = (hoursToHorn: number, extra: Partial<VoyageView> = {}): Partial<VoyageView> => ({
  pda: 'pda', voyageId: '7', headstartSecs: 600, hornAt: null, closedAt: null,
  autoHornAt: new Date(NOW.getTime() + hoursToHorn * 3_600_000).toISOString(), ...extra,
});

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('smoke buys, opens, sounds the horn, is refused an early exit and then leaves', async () => {
  const w = world();
  const run = smoke(w.captain, { mint, usdc, yes: true });
  await vi.advanceTimersByTimeAsync(59_000);
  expect(w.sent).toEqual(['open_voyage', 'sound_horn']);
  await vi.advanceTimersByTimeAsync(1_000);
  await run;
  expect(w.sent).toEqual(['open_voyage', 'sound_horn', 'withdraw']);
  expect(w.posted).toContain('/api/trade/submit');
  expect(w.output()).toContain('early withdraw refused');
});

test('without --yes both scripts only print the plan', async () => {
  const w = world({ voyages: [voyage(-200)] });
  await smoke(w.captain, { mint, usdc, yes: false });
  await genesis(w.captain, { mints: [mint], usdc, yes: false });
  expect(w.sent).toEqual([]);
  expect(w.posted).toEqual([]);
  expect(w.output()).toContain('plan: withdraw the unlocked voyage pda');
  expect(w.output()).toContain('nothing was sent');
});

test('genesis leaves a voyage with more than a day to run alone', async () => {
  const w = world({ voyages: [voyage(25)] });
  await genesis(w.captain, { mints: [mint], usdc, yes: true });
  expect(w.sent).toEqual([]);
  expect(w.output()).not.toContain('WARNING');
});

test('genesis warns a day before the auto-horn and opens the next voyage', async () => {
  const w = world({ voyages: [voyage(23)] });
  await genesis(w.captain, { mints: [mint], usdc, yes: true });
  expect(w.output()).toContain(`WARNING ${mint}: auto-horn in 23 h`);
  expect(w.sent).toEqual(['open_voyage']);
});

test('genesis withdraws an unlocked voyage and locks its tokens again without buying', async () => {
  const w = world({ balance: 990n, voyages: [voyage(-200)] });
  await genesis(w.captain, { mints: [mint], usdc, yes: true });
  expect(w.sent).toEqual(['withdraw', 'open_voyage']);
  expect(w.posted).not.toContain('/api/trade/build');
});

test('dust in the wallet does not replace the purchase', async () => {
  const w = world({ balance: 10n });
  await genesis(w.captain, { mints: [mint], usdc, yes: true });
  expect(w.posted).toContain('/api/trade/build');
});

test('a purchase that takes more than the stake, or fails in a simulation, is not signed', async () => {
  for (const [options, error] of [
    [{ spends: usdc + 1n }, 'more than the stake'],
    [{ purchaseErr: { InstructionError: [0, 'Custom'] } }, 'fails in a simulation'],
  ] as const) {
    const w = world(options);
    await expect(genesis(w.captain, { mints: [mint], usdc, yes: true })).rejects.toThrow(error);
    expect(w.posted).not.toContain('/api/trade/submit');
    expect(w.sent).toEqual([]);
  }
});

test('the key comes from a file and neither the output nor an error shows it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fleet-'));
  try {
    const key = Keypair.generate();
    const secret = JSON.stringify([...key.secretKey]);
    writeFileSync(join(dir, 'id.json'), secret);
    expect(readKey(join(dir, 'id.json')).publicKey.equals(key.publicKey)).toBe(true);

    writeFileSync(join(dir, 'broken.json'), secret.slice(0, -1));
    expect(() => readKey(join(dir, 'broken.json'))).toThrow(`cannot read a Solana key from ${join(dir, 'broken.json')}`);
  } finally {
    rmSync(dir, { recursive: true });
  }
  const w = world();
  await smoke(w.captain, { mint, usdc, yes: false });
  for (const secret of [w.key.secretKey.join(','), Buffer.from(w.key.secretKey).toString('base64')]) {
    expect(w.output()).not.toContain(secret);
  }
});

test('the stake is whole dollars inside the limit', () => {
  expect(stake('25')).toBe(25n * MICRO_USDC);
  for (const bad of ['9', '501', '10.5', 'x']) expect(() => stake(bad)).toThrow('from 10 to 500');
});
