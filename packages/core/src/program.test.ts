import { PublicKey } from '@solana/web3.js';
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import idl from './idl.json' with { type: 'json' };
import { rpcInput, STOCK_MINTS } from './index';
import { addStake, openVoyage, PASSENGERS_ABOARD, soundHorn, tokenAddress, voyageAddress, withdraw } from './program';

test('voyages of one captain in one token have different addresses', () => {
  const [program, captain, mint] = [STOCK_MINTS.GOOGL, STOCK_MINTS.AAPL, STOCK_MINTS.NKE].map((k) => new PublicKey(k)) as [PublicKey, PublicKey, PublicKey];
  const first = voyageAddress(program, captain, mint, 1n);
  expect(voyageAddress(program, captain, mint, 1n).equals(first)).toBe(true);
  expect(voyageAddress(program, captain, mint, 2n ** 64n - 1n).equals(first)).toBe(false);
});

test('the builders work with a Buffer that has no 64-bit writers, as in the browser', () => {
  const build = () => openVoyage(voyage, { amount: 5n, headstartSecs: 60, maxDurationSecs: 900 });
  const expected = build();
  const proto = Buffer.prototype as unknown as Record<string, unknown>;
  const saved = ['writeBigUInt64LE', 'writeBigInt64LE'].map((name) => [name, proto[name]] as const);
  try {
    for (const [name] of saved) proto[name] = undefined;
    expect(build()).toEqual(expected);
  } finally {
    for (const [name, writer] of saved) proto[name] = writer;
  }
});

test('a number that does not fit in 64 bits is refused, not wrapped', () => {
  expect(() => addStake(voyage, -1n)).toThrow(RangeError);
  expect(() => addStake(voyage, 2n ** 64n)).toThrow(RangeError);
  expect(() => openVoyage({ ...voyage, voyageId: -1n }, { amount: 1n, headstartSecs: 60, maxDurationSecs: 900 })).toThrow(RangeError);
});

test('the RPC proxy refuses a method outside the list', () => {
  const call = { jsonrpc: '2.0', id: 1, method: 'getProgramAccounts', params: [] };
  expect(rpcInput.safeParse(call).success).toBe(false);
  expect(rpcInput.safeParse({ ...call, method: 'getAccountInfo' }).success).toBe(true);
});

const TOKEN_2022 = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
const voyage = {
  programId: new PublicKey(STOCK_MINTS.GOOGL),
  captain: new PublicKey(STOCK_MINTS.AAPL),
  mint: new PublicKey(STOCK_MINTS.NKE),
  tokenProgram: TOKEN_2022,
  voyageId: 2n ** 63n,
};

test('open_voyage carries its terms and accounts in the order of the program', () => {
  const ix = openVoyage(voyage, { amount: 5n, headstartSecs: 60, maxDurationSecs: 900 });
  expect(ix.data.subarray(0, 8)).toEqual(createHash('sha256').update('global:open_voyage').digest().subarray(0, 8));
  expect(ix.data.readBigUInt64LE(8)).toBe(2n ** 63n);
  expect([16, 24, 32].map((at) => ix.data.readBigInt64LE(at))).toEqual([5n, 60n, 900n]);
  expect(ix.data).toHaveLength(40);

  const pda = voyageAddress(voyage.programId, voyage.captain, voyage.mint, voyage.voyageId);
  const expected = [voyage.captain, voyage.mint, pda, tokenAddress(pda, voyage.mint, TOKEN_2022), tokenAddress(voyage.captain, voyage.mint, TOKEN_2022), TOKEN_2022];
  expect(ix.keys.slice(0, 6).map((k) => k.pubkey.toBase58())).toEqual(expected.map((k) => k.toBase58()));
  expect(ix.keys.filter((k) => k.isSigner).map((k) => k.pubkey)).toEqual([voyage.captain]);
  expect(ix.keys.map((k) => k.isWritable)).toEqual([true, false, true, true, true, false, false, false]);
});

test('the later instructions name the same voyage', () => {
  const pda = voyageAddress(voyage.programId, voyage.captain, voyage.mint, voyage.voyageId);
  for (const ix of [addStake(voyage, 1n), soundHorn(voyage), withdraw(voyage)]) {
    expect(ix.keys.find((k) => k.pubkey.equals(pda))?.isWritable).toBe(true);
  }
  expect(soundHorn(voyage).keys).toHaveLength(2);
});

test('the error for an early exit has the code of the program', () => {
  expect(idl.errors.find((e) => e.name === 'PassengersAboard')?.code).toBe(PASSENGERS_ABOARD);
});
