import { describe, expect, test } from 'vitest';
import { buildRequestSchema, rpcRequestSchema } from './api.ts';
import { STOCK_MINTS } from './constants.ts';

const buy = { wallet: STOCK_MINTS.AAPL, mint: STOCK_MINTS.NKE, side: 'buy', usdc: '1000000', pda: STOCK_MINTS.GOOGL, role: 'passenger' };

describe('the build request', () => {
  test('takes a buy in micro-USDC', () => {
    expect(buildRequestSchema.parse(buy)).toEqual(buy);
  });

  test.each([
    ['a sell without the token amount', { ...buy, side: 'sell' }],
    ['a zero amount', { ...buy, usdc: '0' }],
    ['a fractional amount', { ...buy, usdc: '1.5' }],
    ['a wallet that is not an address', { ...buy, wallet: '0xabc' }],
    ['no voyage', { ...buy, pda: undefined }],
  ])('refuses %s', (_name, body) => {
    expect(buildRequestSchema.safeParse(body).success).toBe(false);
  });
});

test('the RPC proxy refuses a method outside the list', () => {
  const call = { jsonrpc: '2.0', id: 1, method: 'getProgramAccounts', params: [] };
  expect(rpcRequestSchema.safeParse(call).success).toBe(false);
  expect(rpcRequestSchema.safeParse({ ...call, method: 'getAccountInfo' }).success).toBe(true);
});
