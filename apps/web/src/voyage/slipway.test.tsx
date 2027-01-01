import { STAKE } from '@lastout/core';
import { Keypair } from '@solana/web3.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BARE } from '../shared/dazzle/stage/pace';
import { LaunchScreen } from './launch-screen';
import { react, shownBy } from './press.fixture';
import { paintFor, slipOf } from './slipway';

vi.mock('react', async (original) => (await import('./press.fixture')).inSlots(await original()));
const pushed = vi.hoisted(() => [] as string[]);
vi.mock('next/navigation', () => ({ usePathname: () => '/launch', useRouter: () => ({ push: (to: string) => pushed.push(to) }) }));
vi.mock('../shared/dazzle/ui/hooks', async (original) => ({
  ...(await original<typeof import('../shared/dazzle/ui/hooks')>()), useBeat: () => {}, useSide: () => true,
}));
const TOKEN = { mint: 'Mint', symbol: 'BONK', price: 2 };
vi.mock('../shared/use-load', () => ({ useLoad: () => ({ data: [TOKEN], stale: false, loadedAt: 0 }) }));
const wallet = vi.hoisted(() => ({ publicKey: null as unknown, signAllTransactions: async () => [] }));
vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => wallet }));
vi.hoisted(() => { process.env.NEXT_PUBLIC_PROGRAM_ID = '11111111111111111111111111111111'; });
// The chain and the ship are outside: the test says when the lock is confirmed and when the ship has stopped.
const lock = vi.hoisted(() => ({} as { confirm: (pda: string) => void; fail: (e: Error) => void }));
vi.mock('./launch', async (original) => ({
  ...(await original<typeof import('./launch')>()),
  loadPending: () => null,
  launch: () => new Promise<string>((confirm, fail) => Object.assign(lock, { confirm, fail })),
}));
const ship = vi.hoisted(() => ({ busy: false, stops: 0 } as { busy: boolean; stops: number; stood: (here: boolean) => void }));
vi.mock('./slipway', async (original) => ({
  ...(await original<typeof import('./slipway')>()),
  useSlipway: (_address: string, _paint: number, busy: boolean) => {
    ship.busy = busy;
    return { launched: () => { ship.stops += 1; return new Promise<boolean>((stood) => { ship.stood = stood; }); } };
  },
}));

interface Props { children?: unknown; inputMode?: string; disabled?: boolean; onClick?: () => void; onChange?: (e: object) => void }

const shown = () => shownBy<Props>(() => LaunchScreen({ mint: TOKEN.mint }), [TOKEN]);
const button = () => shown().find((p) => p.children === 'Launch' && p.onClick)!;
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('the stripes of the launch page', () => {
  beforeEach(() => {
    react.slots.length = 0;
    pushed.length = 0;
    ship.stops = 0;
    wallet.publicKey = Keypair.generate().publicKey;
    shown().find((p) => p.inputMode === 'decimal')!.onChange!({ target: { value: '10' } });
    button().onClick!();
  });

  it('stop when the lock is confirmed and not when the button is pressed, and then the voyage opens', async () => {
    await settle();
    expect(button().disabled).toBe(true);
    expect(ship).toMatchObject({ busy: true, stops: 0 });
    lock.confirm('Voyage');
    await settle();
    expect(ship.stops).toBe(1);
    expect(pushed).toEqual([]);
    ship.stood(true);
    await settle();
    expect(pushed).toEqual(['/v/Voyage']);
  });

  it('go on running after a launch that failed', async () => {
    lock.fail(new Error('The network did not confirm the lock.'));
    await settle();
    expect(button().disabled).toBe(false);
    expect(ship).toMatchObject({ busy: false, stops: 0 });
    expect(pushed).toEqual([]);
  });

  it('do not pull back a captain who left while the ship was stopping', async () => {
    lock.confirm('Voyage');
    await settle();
    ship.stood(false);
    await settle();
    expect(pushed).toEqual([]);
  });
});

describe('the wait for the ship to stop', () => {
  // The test mocks the hook for the page above; this is the real wait behind it.
  const wait = async () => (await vi.importActual<typeof import('./slipway')>('./slipway')).seenToStop;
  const drawn = (canDraw: boolean) => ({ current: { canDraw, launch: async () => {} } as { canDraw: boolean; launch: () => Promise<void> } | null });

  it('ends with the voyage for a captain who stayed', async () => {
    expect(await (await wait())(drawn(true), true, () => {})).toBe(true);
  });

  it('keeps away a captain who left before the lock was confirmed', async () => {
    expect(await (await wait())({ current: null }, true, () => {})).toBe(false);
  });

  it('keeps away a captain who left while the stripes were stopping', async () => {
    const seenToStop = await wait();
    vi.useFakeTimers();
    const stage = drawn(true);
    const stood = seenToStop(stage, false, () => {});
    stage.current = null;
    await vi.runAllTimersAsync();
    expect(await stood).toBe(false);
    vi.useRealTimers();
  });

  it('is none where no ship can be drawn', async () => {
    expect(await (await wait())(drawn(false), false, () => {})).toBe(true);
  });
});

describe('the ship on the slip', () => {
  it('has no paint until a token is chosen, and the more the larger the stake', () => {
    expect(paintFor(false, STAKE.max)).toBe(BARE);
    expect(paintFor(true, null)).toBe(690);
    const middle = paintFor(true, STAKE.min * 4n);
    expect(middle).toBeGreaterThan(690);
    expect(middle).toBeLessThan(1100);
    expect(paintFor(true, STAKE.max)).toBe(1100);
    expect(paintFor(true, STAKE.max * 9n)).toBe(1100);
  });

  it('stands on the water of the page and before its sun, wherever the page is scrolled to', () => {
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, bottom: top + height }) as DOMRect;
    const slip = slipOf(box(100, -50, 1000, 900), box(100, -50, 1000, 612), box(500, 100, 316, 316));
    expect(slip).toEqual({ width: 1000, height: 900, water: 612, k: 1, cx: 747 });
  });
});
