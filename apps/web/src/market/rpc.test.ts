import { RPC_METHODS } from '@lastout/core';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { POST } from '../../app/api/rpc/route';
import { RPC_CALLS_PER_MINUTE } from './rpc';

const KEY = 'test-rpc-key-aaaaaaaa';
const node = vi.fn<typeof fetch>();
let client = 0;

// Each test calls from its own address: the limit counts per address.
const call = (body: unknown, ip = `10.0.0.${client}`) =>
  POST(new Request('http://x/api/rpc', { method: 'POST', headers: { 'fly-client-ip': ip }, body: JSON.stringify(body) }));
const blockhash = { jsonrpc: '2.0', id: 7, method: 'getLatestBlockhash' };

beforeEach(() => {
  client += 1;
  vi.stubEnv('RPC_URL', `https://node.example/v2/${KEY}?api-key=${KEY}`);
  vi.stubGlobal('fetch', node);
  node.mockReset().mockImplementation(async () => new Response('{"jsonrpc":"2.0","id":7,"result":1}'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /api/rpc', () => {
  test.each(RPC_METHODS)('passes %s to the node and returns its answer', async (method) => {
    const res = await call({ ...blockhash, method, params: ['a'] });
    expect([res.status, await res.json()]).toEqual([200, { jsonrpc: '2.0', id: 7, result: 1 }]);
    expect(JSON.parse(node.mock.calls[0]![1]!.body as string)).toEqual({ ...blockhash, method, params: ['a'] });
  });

  test.each([
    ['a method outside the list', { ...blockhash, method: 'getProgramAccounts' }],
    ['a batch', [blockhash, blockhash]],
  ])('refuses %s without calling the node', async (_, body) => {
    const res = await call(body);
    expect([res.status, (await res.json()).error.code]).toEqual([400, 'BAD_REQUEST']);
    expect(node).not.toHaveBeenCalled();
  });

  test('cuts the key out of the answer of the node', async () => {
    node.mockImplementation(async () => new Response(JSON.stringify({ error: { message: `bad key ${KEY} at ${process.env.RPC_URL}` } })));
    const text = await (await call(blockhash)).text();
    expect(text).toContain('bad key ***');
    expect(text).not.toContain(KEY);
  });

  test.each([
    ['is unreachable', () => Promise.reject(new Error(`connect to ${KEY} failed`)), 502, 'RPC_UNAVAILABLE'],
    ['rejects the key', async () => new Response(`no access for ${KEY}`, { status: 401 }), 502, 'RPC_UNAVAILABLE'],
    ['is busy', async () => new Response(KEY, { status: 429 }), 429, 'RATE_LIMITED'],
  ])('answers without the key when the node %s', async (_, answer, status, code) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    node.mockImplementation(answer);
    const res = await call(blockhash);
    const text = await res.text();
    expect([res.status, JSON.parse(text).error.code]).toEqual([status, code]);
    expect(text + JSON.stringify(log.mock.calls)).not.toContain(KEY);
  });

  test('limits one address and leaves the others alone', async () => {
    for (let i = 0; i < RPC_CALLS_PER_MINUTE; i += 1) expect((await call(blockhash, '1.1.1.1')).status).toBe(200);
    expect((await call(blockhash, '1.1.1.1')).status).toBe(429);
    expect((await call(blockhash, '2.2.2.2')).status).toBe(200);
  });
});
