import { trades, users, voyages } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GET as one } from '../../app/api/voyages/[pda]/route';
import { GET as list } from '../../app/api/voyages/route';

const BLOCK_TIME = '2026-01-01T12:00:00.000Z';
const node = vi.fn<typeof fetch>();

/** The Clock sysvar as the node returns it, with `unix_timestamp` set to the given moment. */
function clock(iso: string) {
  const data = Buffer.alloc(40);
  data.writeBigInt64LE(BigInt(Date.parse(iso) / 1000), 32);
  return new Response(JSON.stringify({ result: { value: { data: [data.toString('base64'), 'base64'] } } }));
}

const listAll = () => list(new Request('http://x/api/voyages'));
const read = (pda: string) => one(new Request(`http://x/api/voyages/${pda}`), { params: Promise.resolve({ pda }) });

const at = new Date('2026-01-01T10:00:00Z');
const open = {
  pda: 'open', voyageId: '18446744073709551615', captain: 'cap', mint: 'mint', mode: 'blitz', initialAmount: '100',
  totalStaked: '150', headstartSecs: 60, createdAt: at, maxExpiryAt: new Date('2026-01-02T10:00:00Z'),
  autoHornAt: new Date('2026-01-02T09:59:00Z'), entryPrice: '0.5', impactBps: 12,
} as const;

let day = 0;
beforeEach(() => {
  // A new day for every test, so the cached block time of the previous one has expired.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 0, (day += 1)) });
  vi.stubEnv('RPC_URL', 'https://node.example');
  vi.stubGlobal('fetch', node);
  node.mockReset().mockImplementation(async () => clock(BLOCK_TIME));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (globalThis as { lastoutDb?: unknown }).lastoutDb;
});

async function seeded() {
  const { db } = await testDb();
  (globalThis as { lastoutDb?: unknown }).lastoutDb = db;
  await db.insert(users).values({ wallet: 'cap', handle: 'ahab', isGenesis: true });
  await db.insert(voyages).values([
    open,
    { ...open, pda: 'closed', captain: 'nobody', createdAt: new Date('2025-12-31T10:00:00Z'), closedAt: at, hornAt: at },
  ]);
  const trade = { pda: 'open', wallet: 'w', role: 'passenger', side: 'buy', tokenAmount: '5', usdcAmount: 1_000_000n } as const;
  await db.insert(trades).values([
    { ...trade, signature: 'late', status: 'confirmed', blockTime: new Date('2026-01-01T11:00:00Z') },
    { ...trade, signature: 'early', status: 'confirmed', blockTime: at },
    { ...trade, signature: 'waiting' },
    { ...trade, signature: 'broken', status: 'failed' },
    { ...trade, signature: 'elsewhere', pda: 'closed', status: 'confirmed', blockTime: at },
  ]);
}

describeDb('GET /api/voyages', () => {
  test('returns open and closed voyages with the time of the last block', async () => {
    await seeded();
    const body = await (await listAll()).json();
    expect(body.chainTime).toBe(BLOCK_TIME);
    expect(body.voyages.map((v: { pda: string }) => v.pda)).toEqual(['open', 'closed']);
    expect(body.voyages[0]).toEqual({
      ...open, createdAt: '2026-01-01T10:00:00.000Z', maxExpiryAt: '2026-01-02T10:00:00.000Z',
      autoHornAt: '2026-01-02T09:59:00.000Z', hornAt: null, closedAt: null, boardingOpen: true,
      captainHandle: 'ahab', isGenesis: true,
    });
    expect(body.voyages[1]).toMatchObject({ captainHandle: null, isGenesis: false, closedAt: '2026-01-01T10:00:00.000Z' });
  });

  test('asks the node for the time once within the cache window', async () => {
    await seeded();
    await Promise.all([listAll(), listAll()]);
    vi.advanceTimersByTime(1_000);
    await read('open');
    expect(node).toHaveBeenCalledOnce();

    node.mockImplementation(async () => clock('2026-01-01T12:00:02Z'));
    vi.advanceTimersByTime(1_000);
    expect((await (await listAll()).json()).chainTime).toBe('2026-01-01T12:00:02.000Z');
  });

  test('does not keep a failed answer of the node', async () => {
    await seeded();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    node.mockImplementationOnce(async () => new Response('{"error":{"code":-32005}}'));
    expect((await listAll()).status).toBe(502);
    expect((await listAll()).status).toBe(200);
  });

  test('keeps the newer answer when an older call fails late', async () => {
    await seeded();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail = () => {};
    node.mockImplementationOnce(() => new Promise((_, reject) => (fail = () => reject(new Error('timeout')))));
    const slow = listAll();
    await vi.waitFor(() => expect(node).toHaveBeenCalledOnce());
    vi.advanceTimersByTime(2_000);
    expect((await listAll()).status).toBe(200);
    fail();
    expect((await slow).status).toBe(502);
    await listAll();
    expect(node).toHaveBeenCalledTimes(2);
  });

  test('returns one voyage with its confirmed trades only, oldest first', async () => {
    await seeded();
    const body = await (await read('open')).json();
    expect(body.voyage).toMatchObject({ pda: 'open', captainHandle: 'ahab' });
    expect(body.chainTime).toBe(BLOCK_TIME);
    expect(body.trades.map((t: { signature: string }) => t.signature)).toEqual(['early', 'late']);
    expect(body.trades[0]).toEqual({
      signature: 'early', wallet: 'w', role: 'passenger', side: 'buy', tokenAmount: '5', usdcAmount: '1000000',
      at: '2026-01-01T10:00:00.000Z',
    });
  });

  test('answers 404 to an address with no voyage', async () => {
    await seeded();
    const res = await read('stranger');
    expect([res.status, (await res.json()).error.code]).toEqual([404, 'VOYAGE_NOT_FOUND']);
  });
});
