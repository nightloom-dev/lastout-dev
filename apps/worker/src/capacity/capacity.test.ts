import { VOYAGE_CHANNEL } from '@lastout/core';
import { trades, voyages } from '@lastout/core/db';
import { listen } from '@lastout/core/listen';
import { describeDb, testDb } from '@lastout/core/testing';
import { VibedError } from '@lastout/vibed/cards';
import { createTerminalClient, type TerminalClient } from '@lastout/vibed/terminal';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { startCapacity } from './index';

const NOW = new Date('2027-01-02T12:00:00Z');
/** The ship of every test holds this many base units: at the price nobody moved they bring $100. */
const VOLUME = 1_000_000n;

type Voyage = typeof voyages.$inferInsert;

/** A price source that loses `lost[mint]` basis points on the whole volume; a mint without an entry is not priced. */
function market(lost: Record<string, number>) {
  const quote = vi.fn(async ({ mint, amount }: { mint: string; amount?: string }) => {
    const bps = lost[mint];
    if (bps === undefined) throw new VibedError(500, 'UNKNOWN');
    const part = BigInt(amount!);
    const out = part === VOLUME ? 100_000_000n * BigInt(10_000 - bps) / 10_000n : part * 100n;
    return { amountIn: amount!, amountOut: String(out), minAmountOut: String(out), feeOut: '0', partnerFee: '0' };
  });
  return { lost, quote, terminal: { quote } as unknown as TerminalClient };
}

const jupiter = vi.fn<typeof fetch>();
/** Real time for a pass that should not have started to reach the database and the price source. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

beforeEach(() => {
  // The database driver keeps its real timers.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: NOW });
  jupiter.mockReset().mockImplementation(async () => new Response(null, { status: 500 }));
  vi.stubGlobal('fetch', jupiter);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describeDb('capacity', () => {
  const setup = async () => {
    const { db, url, pool } = await testDb();
    const add = (pda: string, over: Partial<Voyage> = {}) => db.insert(voyages).values({
      pda, voyageId: '1', captain: 'captain', mint: pda, mode: 'blitz', initialAmount: String(VOLUME), totalStaked: String(VOLUME),
      headstartSecs: 60, createdAt: NOW, maxExpiryAt: new Date('2027-01-03T12:00:00Z'), autoHornAt: new Date('2027-01-03T11:00:00Z'), ...over,
    });
    const state = async (pda: string) => {
      const [v] = await db.select().from(voyages).where(eq(voyages.pda, pda));
      return { impactBps: v!.impactBps, boardingOpen: v!.boardingOpen };
    };
    const told: string[] = [];
    let connected = false;
    const stopListening = listen(url, [VOYAGE_CHANNEL], (_, pda) => told.push(pda), () => { connected = true; });
    onTestFinished(stopListening);
    await vi.waitFor(() => expect(connected).toBe(true));
    /** Every notification sent before this call has arrived when it returns. */
    const notified = async () => {
      await pool.query(`select pg_notify($1, 'end')`, [VOYAGE_CHANNEL]);
      await vi.waitFor(() => expect(told).toContain('end'));
      return told.splice(0).filter((pda) => pda !== 'end');
    };
    return { db, add, state, notified };
  };
  /** Runs the loop until the test ends. */
  const start = (options: Parameters<typeof startCapacity>[0]) => {
    const stop = startCapacity(options);
    onTestFinished(stop);
    return stop;
  };

  test('closes the boarding above 5% and opens it again, telling only about changes', async () => {
    const { db, add, state, notified } = await setup();
    await add('ship');
    const { lost, quote, terminal } = market({ ship: 500 });
    start({ db, terminal });
    await vi.waitFor(async () => expect(await state('ship')).toEqual({ impactBps: 500, boardingOpen: true }));
    expect(await notified()).toEqual(['ship']);

    lost.ship = 501;
    // Waiting above has moved the fake clock a little, so the check stays clear of the boundary.
    await vi.advanceTimersByTimeAsync(28_000);
    await settle();
    expect(quote).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.waitFor(async () => expect(await state('ship')).toEqual({ impactBps: 501, boardingOpen: false }));
    expect(await notified()).toEqual(['ship']);

    await vi.advanceTimersByTimeAsync(30_000);
    await vi.waitFor(() => expect(quote).toHaveBeenCalledTimes(6));
    expect(await notified()).toEqual([]);

    lost.ship = 120;
    await vi.advanceTimersByTimeAsync(30_000);
    await vi.waitFor(async () => expect(await state('ship')).toEqual({ impactBps: 120, boardingOpen: true }));
    expect(await notified()).toEqual(['ship']);
  });

  test('measures the lock of the captain with what the passengers hold', async () => {
    const { db, add, state } = await setup();
    await add('ship', { initialAmount: '600000', totalStaked: '600000' });
    await db.insert(trades).values({ signature: 's', pda: 'ship', wallet: 'ann', role: 'passenger', side: 'buy', status: 'confirmed', tokenAmount: '400000' });
    const { quote, terminal } = market({ ship: 300 });
    start({ db, terminal });
    await vi.waitFor(async () => expect((await state('ship')).impactBps).toBe(300));
    expect(quote.mock.calls[0]![0]).toMatchObject({ side: 'sell', wallet: 'captain', mint: 'ship', amount: String(VOLUME) });
  });

  test('leaves alone a voyage that is not active', async () => {
    const { db, add, state, notified } = await setup();
    await add('horn', { hornAt: NOW });
    await add('auto', { autoHornAt: NOW });
    await add('closed', { closedAt: NOW });
    await add('ship');
    const { quote, terminal } = market({ horn: 900, auto: 900, closed: 900, ship: 900 });
    const stop = start({ db, terminal });
    await stop();
    for (const pda of ['horn', 'auto', 'closed']) expect(await state(pda)).toEqual({ impactBps: null, boardingOpen: true });
    expect(new Set(quote.mock.calls.map(([order]) => order.mint))).toEqual(new Set(['ship']));
    expect(await notified()).toEqual(['ship']);
  });

  test('keeps the previous estimate of a voyage that cannot be measured and measures the others', async () => {
    const { db, add, state, notified } = await setup();
    await add('broken', { impactBps: 700, boardingOpen: false });
    await add('ship');
    const { terminal } = market({ ship: 100 });
    await start({ db, terminal })();
    expect(await state('broken')).toEqual({ impactBps: 700, boardingOpen: false });
    expect(await state('ship')).toEqual({ impactBps: 100, boardingOpen: true });
    expect(await notified()).toEqual(['ship']);
    expect(console.error).toHaveBeenCalledWith('capacity: not measured', 'broken', expect.any(String));
  });

  test('takes the prices from Jupiter without a key of the terminal', async () => {
    const { db, add, state } = await setup();
    await add('ship');
    jupiter.mockImplementation(async (url) => {
      const amount = BigInt(new URL(String(url)).searchParams.get('amount')!);
      return Response.json({ outAmount: String(amount === VOLUME ? 90_000_000n : amount * 100n) });
    });
    await start({ db, terminal: createTerminalClient('') })();
    expect(await state('ship')).toEqual({ impactBps: 1000, boardingOpen: false });
    expect(jupiter.mock.calls.every(([url]) => String(url).includes('jup.ag'))).toBe(true);
  });

  test('closes the boarding of a ship that cannot be sold at once and opens it when a quote returns', async () => {
    const { db, add, state, notified } = await setup();
    await add('ship', { impactBps: 100 });
    let buyers = false;
    jupiter.mockImplementation(async (url) => {
      if (!buyers) return Response.json({ errorCode: 'NO_ROUTES_FOUND' }, { status: 400 });
      const amount = BigInt(new URL(String(url)).searchParams.get('amount')!);
      return Response.json({ outAmount: String(amount * 100n) });
    });
    start({ db, terminal: createTerminalClient('') });
    await vi.waitFor(async () => expect(await state('ship')).toEqual({ impactBps: 10_000, boardingOpen: false }));
    expect(await notified()).toEqual(['ship']);

    buyers = true;
    await vi.advanceTimersByTimeAsync(30_000);
    await vi.waitFor(async () => expect(await state('ship')).toEqual({ impactBps: 0, boardingOpen: true }));
    expect(await notified()).toEqual(['ship']);
  });

  test('does not start a pass over a running one, and stop() waits for it', async () => {
    const { db, add, state } = await setup();
    await add('ship');
    const { quote, terminal } = market({ ship: 100 });
    const answer = quote.getMockImplementation()!;
    const held: (() => void)[] = [];
    quote.mockImplementationOnce(async (order) => {
      await new Promise<void>((release) => held.push(release));
      return answer(order);
    });
    const stop = start({ db, terminal });
    await vi.waitFor(() => expect(held).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(90_000);
    await settle();
    expect(quote).toHaveBeenCalledTimes(1);

    let stopped = false;
    const stopping = stop().then(() => { stopped = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    held[0]!();
    await stopping;
    expect(await state('ship')).toEqual({ impactBps: 100, boardingOpen: true });
  });
});
