import { PublicKey } from '@solana/web3.js';
import { expect, test } from 'vitest';
import { rpcInput, STOCK_MINTS } from './index';
import { voyageAddress } from './program';

test('voyages of one captain in one token have different addresses', () => {
  const [program, captain, mint] = [STOCK_MINTS.GOOGL, STOCK_MINTS.AAPL, STOCK_MINTS.NKE].map((k) => new PublicKey(k)) as [PublicKey, PublicKey, PublicKey];
  const first = voyageAddress(program, captain, mint, 1n);
  expect(voyageAddress(program, captain, mint, 1n).equals(first)).toBe(true);
  expect(voyageAddress(program, captain, mint, 2n ** 64n - 1n).equals(first)).toBe(false);
});

test('the RPC proxy refuses a method outside the list', () => {
  const call = { jsonrpc: '2.0', id: 1, method: 'getProgramAccounts', params: [] };
  expect(rpcInput.safeParse(call).success).toBe(false);
  expect(rpcInput.safeParse({ ...call, method: 'getAccountInfo' }).success).toBe(true);
});
