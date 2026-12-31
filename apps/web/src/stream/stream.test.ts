import type { StreamEvent } from '@lastout/core';
import { trades, voyageEvents, voyages } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { sql } from 'drizzle-orm';
import { expect, onTestFinished, test, vi } from 'vitest';
import { createHub } from './hub';
import { stream } from './index';

const T = (s: number) => new Date(Date.UTC(2027, 0, 2, 12, 0, s));
const voyage = (pda: string) => ({
  pda, voyageId: '1', captain: 'c', mint: 'm', mode: 'blitz', initialAmount: '1', totalStaked: '1', headstartSecs: 60,
  createdAt: T(0), maxExpiryAt: T(3600), autoHornAt: T(3540),
}) as const;

describeDb('stream', () => {
  const setup = async () => {
    const { db, pool, url } = await testDb();
    await db.insert(voyages).values([voyage('a'), voyage('b')]);
    await db.insert(voyageEvents).values({ signature: 'old', ixIndex: 0, pda: 'a', type: 'voyage_opened', data: {}, blockTime: T(0) });
    const hub = createHub(db, url);
    onTestFinished(() => hub.stop());
    const notify = (pda: string) => db.execute(sql`select pg_notify('voyage', ${pda})`);
    const horn = async (pda: string, signature = `horn-${pda}`) => {
      await db.update(voyages).set({ hornAt: T(10) }).where(sql`pda = ${pda}`);
      await db.insert(voyageEvents).values({ signature, ixIndex: 0, pda, type: 'horn', data: { auto: false }, blockTime: T(10) });
    };
    // The hub is ready once a change reaches a client.
    const probe: StreamEvent[] = [];
    const off = await hub.subscribe((e) => probe.push(e));
    let bps = 0;
    await vi.waitFor(async () => {
      await db.update(voyages).set({ impactBps: ++bps }).where(sql`pda = 'b'`);
      await notify('b');
      expect(probe.length).toBeGreaterThan(0);
    });
    off();
    return { db, pool, url, hub, notify, horn, probe };
  };
  const hornOf = (pda: string) => ({ type: 'horn', pda, at: T(10).toISOString(), unlockAt: T(70).toISOString(), auto: false });

  test('sends each new row once, to its voyage and to the feed, and no history', async () => {
    const { db, hub, notify, horn, probe } = await setup();
    const [a, b, feed]: StreamEvent[][] = [[], [], []];
    await hub.subscribe((e) => a!.push(e), 'a');
    await hub.subscribe((e) => { if (e.type !== 'capacity') b!.push(e); }, 'b');
    await hub.subscribe((e) => { if (e.type !== 'capacity') feed!.push(e); });
    await horn('a');
    await db.insert(trades).values([
      { signature: 't1', pda: 'a', wallet: 'w', role: 'passenger', side: 'sell', status: 'confirmed', usdcAmount: 1_090_000n, blockTime: T(12) },
      { signature: 't2', pda: 'a', wallet: 'w', role: 'passenger', side: 'sell' },
    ]);
    await Promise.all([notify('a'), notify('a'), notify('a')]);
    const expected = [hornOf('a'), { type: 'trade', pda: 'a', wallet: 'w', side: 'sell', usdc: '1090000', at: T(12).toISOString() }];
    await vi.waitFor(() => expect(feed).toHaveLength(2));
    await notify('b');
    await new Promise((r) => setTimeout(r, 100));
    expect([a, feed, b]).toEqual([expected, expected, []]);
    expect(probe.every((e) => e.type === 'capacity')).toBe(true);
  });

  test('a horn written while the database connection was down still arrives, once', async () => {
    const { pool, hub, horn } = await setup();
    const got: StreamEvent[] = [];
    await hub.subscribe((e) => got.push(e), 'a');
    await pool.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and query like 'listen%'`);
    await horn('a'); // nobody hears a notification now
    await vi.waitFor(() => expect(got).toEqual([hornOf('a')]), 5000);
  });

  test('a tab that connects after the horn gets it', async () => {
    const { db, url, horn, hub } = await setup();
    await horn('a');
    Object.assign(globalThis, { lastoutDb: db, lastoutHub: hub });
    vi.stubEnv('DATABASE_URL', url);
    const abort = new AbortController();
    const res = await stream(new Request('http://x/api/stream?pda=a', { signal: abort.signal }));
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    while (!text.includes('data:')) text += (await reader.read()).value;
    expect(JSON.parse(text.split('data: ')[1]!)).toEqual(hornOf('a'));
    abort.abort();
  });
});
