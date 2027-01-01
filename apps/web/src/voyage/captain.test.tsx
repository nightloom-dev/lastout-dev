import type { TradeView, VoyagePhase, VoyageView } from '@lastout/core';
import { PASSENGERS_ABOARD, soundHorn, voyageAddress } from '@lastout/core/program';
import { Keypair, PublicKey, VersionedTransaction } from '@solana/web3.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shorten } from '../shared/format';
import { betray, fits } from './betrayal';
import { BetrayalResult } from './betrayal-panel';
import { TryToLeave, type Attempt } from './try-to-leave';
import { sendCaptain, stakeUnits, voyageRef, whenWithdrawWorks } from './captain';
import { CaptainPanel } from './captain-panel';
import type { Mint } from './chain';
import { loadReplay, playReplay, replaySteps } from './replay';

// The wallet extension is outside the app.
vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => ({ signTransaction: async () => {} }) }));

const now = Date.parse('2027-01-02T12:00:00.000Z');
const at = (secs: number) => new Date(now + secs * 1000).toISOString();
const key = () => Keypair.generate().publicKey.toBase58();
const programId = key();
const owner = Keypair.generate();
const tokenProgram = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const mint: Mint = { address: key(), program: tokenProgram, decimals: 6, multiplier: 1 };
const voyage = (over: Partial<VoyageView> = {}): VoyageView => ({
  pda: 'PdaOne', voyageId: '7', captain: owner.publicKey.toBase58(), captainHandle: null, isGenesis: false, mint: mint.address,
  mode: 'blitz', initialAmount: '1', totalStaked: '1', headstartSecs: 60, createdAt: at(-600), maxExpiryAt: at(9000),
  hornAt: null, autoHornAt: at(8000), closedAt: null, entryPrice: null, impactBps: null, boardingOpen: true, ...over,
});
const refusal = { err: { InstructionError: [0, { Custom: PASSENGERS_ABOARD }] }, logs: ['Program log: PassengersAboard'] };

/** A node and our API: each call takes the next answer of its method or path, and the last one repeats. */
function network(answers: Record<string, unknown[]>) {
  const calls: { name: string; body?: { method?: string; params?: unknown[] } }[] = [];
  vi.stubGlobal('fetch', async (path: string, init: { body?: string }) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    const name: string = path === '/api/rpc' ? body.method : path;
    calls.push({ name, body });
    const list = answers[name]!;
    const answer = list.length > 1 ? list.shift() : list[0];
    return Response.json(path === '/api/rpc' ? { result: answer } : answer);
  });
  return calls;
}
const simulated = (value: object) => ({ value });
const mintAccount = { value: { owner: tokenProgram, data: { parsed: { info: { decimals: 6 } } } } };

beforeEach(() => {
  vi.useFakeTimers({ now });
  vi.stubEnv('NEXT_PUBLIC_PROGRAM_ID', programId);
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Simulate Betrayal', () => {
  const pda = () =>
    voyageAddress(new PublicKey(programId), owner.publicKey, new PublicKey(mint.address), 7n).toBase58();

  it('shows the real logs, the code and both accounts without any wallet', async () => {
    const calls = network({ getAccountInfo: [mintAccount], simulateTransaction: [simulated(refusal)] });
    const result = (await betray(voyage(), now))!;
    const [transaction, options] = calls.at(-1)!.body!.params as [string, object];
    expect(options).toMatchObject({ sigVerify: false, replaceRecentBlockhash: true });
    const sent = VersionedTransaction.deserialize(Buffer.from(transaction, 'base64'));
    expect(sent.message.staticAccountKeys[0]!.toBase58()).toBe(owner.publicKey.toBase58());
    expect(calls.map((c) => c.name)).not.toContain('sendTransaction');

    const html = renderToStaticMarkup(<BetrayalResult result={result} screen={pda()} />);
    expect(html).not.toContain('another');
    expect(html).toContain('PassengersAboard');
    expect(html).toContain('Program log:');
    expect(html).not.toContain('Recorded');
    expect(html).toContain(`href="https://solscan.io/account/${programId}"`);
    expect(html).toContain(`href="https://solscan.io/account/${pda()}"`);
  });

  it('takes a voyage with more than an hour left before unlock', async () => {
    expect(fits(voyage({ autoHornAt: at(3541) }), now)).toBe(true);
    expect(fits(voyage({ autoHornAt: at(3540) }), now)).toBe(false);
    expect(fits(voyage({ hornAt: at(-1) }), now)).toBe(false);
    const calls = network({
      '/api/voyages': [{ voyages: [voyage({ pda: 'soon', autoHornAt: at(60) }), voyage()] }],
      getAccountInfo: [mintAccount],
      simulateTransaction: [simulated(refusal)],
    });
    const result = (await betray(voyage({ hornAt: at(-1) }), now))!;
    expect(result.voyage).toBe(pda());
    expect(calls[0]!.name).toBe('/api/voyages');
    const html = renderToStaticMarkup(<BetrayalResult result={result} screen="PdaOfThisScreen" />);
    expect(html).toContain(`Simulated on another active voyage, not this one: ${shorten(pda())}`);
  });

  it('shows the earlier run as recorded, with its time, when no voyage fits', async () => {
    const over = voyage({ closedAt: at(-1) });
    network({ '/api/voyages': [{ voyages: [over] }], getAccountInfo: [mintAccount], simulateTransaction: [simulated(refusal)] });
    expect(await betray(over, now)).toBeNull();
    await betray(voyage(), now);
    const later = (await betray(over, now + 86_400_000))!;
    expect(later).toMatchObject({ recorded: true, at: at(0), code: 'PassengersAboard' });
    const html = renderToStaticMarkup(<BetrayalResult result={later} screen="PdaOfThisScreen" />);
    expect(html).toContain(`Recorded on another voyage, not this one: ${shorten(pda())}`);
    expect(html).toContain('Recorded ·');
    expect(html).toContain('02 Jan 2027 12:00:00 GMT');
  });
});

describe('Simulate Betrayal away from a voyage', () => {
  const pier = (over: Partial<Attempt>) => renderToStaticMarkup(
    <TryToLeave attempt={{ busy: false, error: '', ...over }} onRun={() => {}}>terms</TryToLeave>,
  );

  it('tries the first voyage that fits and says the program refused', async () => {
    network({
      '/api/voyages': [{ voyages: [voyage({ autoHornAt: at(60) }), voyage()] }],
      getAccountInfo: [mintAccount],
      simulateTransaction: [simulated(refusal)],
    });
    const result = (await betray(undefined, now))!;
    const html = pier({ result });
    expect(html).toContain('The program refused the captain: PassengersAboard');
    expect(html).toContain(`href="/v/${result.voyage}"`);
    expect(html).not.toContain('Recorded');
    expect(pier({ result: { ...result, recorded: true } })).toContain('Recorded · Sat, 02 Jan 2027 12:00:00 GMT');
  });

  it('does not call another answer a refusal', async () => {
    network({
      '/api/voyages': [{ voyages: [voyage()] }], getAccountInfo: [mintAccount],
      simulateTransaction: [simulated({ err: 'AccountNotFound', logs: [] })],
    });
    const html = pier({ result: await betray(undefined, now) });
    expect(html).toContain('Unexpected answer');
    expect(html).not.toContain('The program said no');
    expect(html).not.toContain('before the horn');
  });

  it('keeps the button while it waits, fails or has nothing to try', async () => {
    network({ '/api/voyages': [{ voyages: [] }] });
    expect(pier({ result: await betray(undefined, now) })).toContain('No voyage can be simulated right now');
    expect(pier({ error: 'The node is off.' })).toMatch(/role="alert">The node is off\..*Simulate Betrayal/);
    expect(pier({ busy: true })).toMatch(/Simulating….*disabled="">Simulate Betrayal/);
  });
});

describe('buttons of the captain', () => {
  const panel = (phase: VoyagePhase) => renderToStaticMarkup(
    <CaptainPanel voyage={voyage()} phase={phase} mint={mint} holdings={{ vault: '1', captain: '500' }} changed={() => {}} />,
  );

  it.each([
    ['active', ['Sound horn', 'Top up']],
    ['horn', []],
    ['unlocked', ['Withdraw']],
    ['closed', []],
  ] as const)('are those of the %s phase', (phase, names) => {
    expect([...panel(phase).matchAll(/>([^<]+)<\/button>/g)].map((m) => m[1])).toEqual(names);
  });

  it('says what the horn does before it is pressed, and asks nothing yet', () => {
    expect(panel('active')).toContain('The horn cannot be taken back');
    expect(panel('active')).not.toContain('Sound the horn');
  });

  it('keeps Withdraw off until a simulation passes', async () => {
    expect(panel('unlocked')).toMatch(/<button[^>]*disabled=""[^>]*>Withdraw/);
    network({ simulateTransaction: [simulated(refusal), simulated({ err: null, logs: [] })] });
    const ready = vi.fn();
    whenWithdrawWorks(voyageRef(voyage(), mint), ready);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(ready).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it('sends the signed instruction and waits for the chain before telling the server', async () => {
    const calls = network({
      getLatestBlockhash: [{ value: { blockhash: key() } }],
      sendTransaction: ['Sig'],
      getSignatureStatuses: [{ value: [null] }, { value: [{ err: null, confirmationStatus: 'confirmed' }] }],
      '/api/voyages/sync': [{}],
    });
    const ref = voyageRef(voyage(), mint);
    const done = sendCaptain(soundHorn(ref), ref.captain, async (tx) => {
      tx.sign([owner]);
      return tx;
    });
    await vi.advanceTimersByTimeAsync(4_000);
    await done;
    expect(calls.map((c) => c.name)).toEqual(
      ['getLatestBlockhash', 'sendTransaction', 'getSignatureStatuses', 'getSignatureStatuses', '/api/voyages/sync'],
    );
  });

  it('reports a transaction the chain refused', async () => {
    network({
      getLatestBlockhash: [{ value: { blockhash: key() } }],
      sendTransaction: ['Sig'],
      getSignatureStatuses: [{ value: [{ err: refusal.err }] }],
    });
    const ref = voyageRef(voyage(), mint);
    const done = expect(sendCaptain(soundHorn(ref), ref.captain, async (tx) => tx)).rejects.toThrow('refused');
    await vi.advanceTimersByTimeAsync(2_000);
    await done;
  });

  it('tops up only with what is on the wallet, also for a scaled token', () => {
    expect(stakeUnits('1.5', mint, '2000000')).toBe(1_500_000n);
    expect(stakeUnits('3', { ...mint, multiplier: 2 }, '2000000')).toBe(1_500_000n);
    for (const bad of ['', '0', '2.000001', '1.0000001']) expect(stakeUnits(bad, mint, '2000000')).toBeNull();
  });
});

describe('Horn Replay', () => {
  const done = voyage({ pda: 'done', isGenesis: true, hornAt: at(-200), closedAt: at(-100) });
  const trade: TradeView = {
    signature: 's', wallet: 'PassengerWa11et', role: 'passenger', side: 'buy', tokenAmount: '1', usdcAmount: '1000000', at: at(-300),
  };

  it('plays a finished voyage of the team from the database', async () => {
    const calls = network({
      '/api/voyages': [{ voyages: [voyage({ closedAt: at(-1) }), voyage({ isGenesis: true }), done] }],
      '/api/voyages/done': [{ voyage: done, trades: [trade] }],
    });
    const steps = (await loadReplay(voyage()))!;
    expect(calls.map((c) => c.name)).toEqual(['/api/voyages', '/api/voyages/done']);
    expect(steps.map((s) => [s.phase, s.text])).toEqual([
      ['active', 'The captain locked the position'],
      ['active', 'Pass…11et bought for $1.00'],
      ['horn', 'The horn sounded'],
      ['closed', 'The captain left'],
    ]);
  });

  it('gives no phase to what the captain did before the lock', () => {
    const before: TradeView = { ...trade, role: 'captain', at: at(-700) };
    expect(replaySteps(done, [before]).slice(0, 2).map((s) => [s.phase, s.text])).toEqual([
      [null, 'The captain bought for $1.00'],
      ['active', 'The captain locked the position'],
    ]);
  });

  it('has nothing to play without such a voyage', async () => {
    network({ '/api/voyages': [{ voyages: [voyage({ closedAt: at(-1) })] }] });
    expect(await loadReplay(voyage())).toBeNull();
  });

  it('shows one more step at a time and then stops', () => {
    const shown: number[] = [];
    playReplay(replaySteps(done, []).length, (n) => shown.push(n));
    vi.advanceTimersByTime(60_000);
    expect(shown).toEqual([1, 2, 3]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
