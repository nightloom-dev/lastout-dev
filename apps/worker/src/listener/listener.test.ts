import { voyageEvents, voyages } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { Keypair, PublicKey, SystemProgram, TransactionMessage, type Connection } from '@solana/web3.js';
import { asc } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { expect, onTestFinished, test, vi } from 'vitest';
import { startListener } from './index';
import { recordTransaction, soundAutoHorns } from './record';

const programId = Keypair.generate().publicKey;
const start = (name: string) => createHash('sha256').update(name).digest().subarray(0, 8);
const NOW = Math.floor(Date.now() / 1000);

/** A chain with one voyage. Accounts are written byte by byte in the field order of the program. */
class Chain {
  pda = Keypair.generate().publicKey;
  captain = Keypair.generate().publicKey;
  mint = Keypair.generate().publicKey;
  staked = 500n;
  horn = 0;
  closed = 0;
  expiry = NOW + 3600;
  owner = programId;
  txs = new Map<string, unknown>();
  onLogs?: (logs: { signature: string; err: null }) => void;

  account() {
    const n = (v: number | bigint) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(v)); return b; };
    return Buffer.concat([start('account:Voyage'), this.captain.toBuffer(), this.mint.toBuffer(), PublicKey.default.toBuffer(),
      n(7), n(500), n(this.staked), n(60), n(NOW - 100), n(this.expiry), n(this.horn), n(this.closed), Buffer.from([255])]);
  }

  send(signature: string, instruction: string, { err = null as unknown, program = programId, inner = false } = {}) {
    const ix = { programId: program, data: start(`global:${instruction}`), keys: [this.captain, this.pda].map((pubkey, i) => ({ pubkey, isSigner: !i, isWritable: true })) };
    const outer = inner ? { ...ix, programId: SystemProgram.programId, keys: [...ix.keys, { pubkey: programId, isSigner: false, isWritable: false }] } : ix;
    const message = new TransactionMessage({ payerKey: this.captain, recentBlockhash: PublicKey.default.toBase58(), instructions: [outer] }).compileToLegacyMessage();
    const index = (k: PublicKey) => message.accountKeys.findIndex((x) => x.equals(k));
    const innerInstructions = inner ? [{ index: 0, instructions: [{ programIdIndex: index(programId), accounts: [index(this.captain), index(this.pda)], data: base58(ix.data) }] }] : [];
    this.txs.set(signature, { slot: 1, blockTime: NOW, meta: { err, innerInstructions }, transaction: { message } });
  }

  rpc = {
    getTransaction: async (s: string) => this.txs.get(s) ?? null,
    getMultipleAccountsInfo: async (keys: PublicKey[]) =>
      keys.map((k) => (k.equals(this.pda) ? { owner: this.owner, data: this.account() } : null)),
    getSignaturesForAddress: async (_: PublicKey, { until }: { until?: string }) => {
      const all = [...this.txs.keys()].reverse();
      return all.slice(0, until ? all.indexOf(until) : undefined).map((signature) => ({ signature, err: null }));
    },
    onLogs: (_: PublicKey, f: Chain['onLogs']) => { this.onLogs = f; return 1; },
    removeOnLogsListener: async () => {},
  } as unknown as Connection;
}

// 32 bytes at a time is all PublicKey can encode, so the 8 bytes get a small encoder.
function base58(data: Buffer) {
  let [n, out] = [BigInt(`0x${data.toString('hex')}`), ''];
  for (; n; n /= 58n) out = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n % 58n)] + out;
  return '1'.repeat(data.findIndex((b) => b !== 0)) + out;
}

describeDb('listener', () => {
  const setup = async () => {
    const { db, pool, url } = await testDb();
    const chain = new Chain();
    const record = (s: string) => recordTransaction(db, chain.rpc, programId, s);
    const events = async () => (await db.select().from(voyageEvents).orderBy(asc(voyageEvents.signature))).map((e) => [e.signature, e.type]);
    const voyage = async () => (await db.select().from(voyages))[0];
    const run = () => {
      const stop = startListener({ db, rpc: chain.rpc, programId, databaseUrl: url });
      onTestFinished(stop);
      return stop;
    };
    return { db, pool, chain, record, events, voyage, run };
  };

  test('records a voyage from its open to the exit, and a repeat changes nothing', async () => {
    const { chain, record, events, voyage } = await setup();
    chain.send('1', 'open_voyage');
    await Promise.all([record('1'), record('1'), record('1')]);
    expect(await voyage()).toMatchObject({
      pda: chain.pda.toBase58(), captain: chain.captain.toBase58(), mint: chain.mint.toBase58(), voyageId: '7', mode: 'blitz',
      initialAmount: '500', headstartSecs: 60, autoHornAt: new Date((NOW + 3540) * 1000), hornAt: null, closedAt: null,
    });
    chain.staked = 900n;
    chain.send('2', 'add_stake');
    await record('2');
    chain.horn = NOW;
    chain.send('3', 'sound_horn', { inner: true });
    await record('3');
    chain.closed = NOW + 60;
    chain.send('4', 'withdraw');
    for (const s of ['4', '3', '1']) await record(s);
    expect(await voyage()).toMatchObject({ totalStaked: '900', hornAt: new Date(NOW * 1000), closedAt: new Date((NOW + 60) * 1000) });
    expect(await events()).toEqual([['1', 'voyage_opened'], ['2', 'stake_added'], ['3', 'horn'], ['4', 'captain_exited']]);
  });

  test('an old answer of a slow node does not take the horn back', async () => {
    const { chain, record, voyage } = await setup();
    chain.horn = NOW;
    chain.send('1', 'sound_horn');
    await record('1');
    chain.horn = 0;
    chain.staked = 1n;
    chain.send('2', 'add_stake');
    await record('2');
    expect(await voyage()).toMatchObject({ hornAt: new Date(NOW * 1000), totalStaked: '500' });
  });

  test('ignores failed transactions, other programs and accounts that are not ours', async () => {
    const { chain, record, events } = await setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    chain.send('failed', 'sound_horn', { err: {} });
    chain.send('other', 'sound_horn', { program: SystemProgram.programId });
    await record('failed');
    await record('other');
    chain.owner = SystemProgram.programId;
    chain.send('fake', 'sound_horn');
    await record('fake');
    expect(await events()).toEqual([]);
    await expect(record('missing')).rejects.toThrow();
  });

  test('the auto-horn sounds once, and not after the captain', async () => {
    const { db, pool, chain, record, events } = await setup();
    chain.expiry = NOW + 50; // the headstart is 60 seconds: the auto-horn is already due
    chain.send('1', 'open_voyage');
    await record('1');
    const client = await pool.connect();
    const heard = vi.fn();
    client.on('notification', (n) => heard(n.payload));
    await client.query('listen voyage');
    await Promise.all([soundAutoHorns(db), soundAutoHorns(db)]);
    await soundAutoHorns(db);
    await vi.waitFor(() => expect(heard.mock.calls).toEqual([[chain.pda.toBase58()]]));
    client.release(true);
    expect(await events()).toEqual([['1', 'voyage_opened'], [`auto:${chain.pda.toBase58()}`, 'horn']]);
    expect((await db.select().from(voyageEvents))[1]).toMatchObject({ data: { auto: true }, blockTime: new Date((NOW - 10) * 1000) });

    await db.delete(voyageEvents);
    await db.update(voyages).set({ hornAt: new Date() });
    await soundAutoHorns(db);
    expect(await events()).toEqual([]);
  });

  test('a horn from the time the worker was stopped is found at the start, and is not taken for an auto-horn', async () => {
    const { chain, record, events, run } = await setup();
    chain.expiry = NOW + 50;
    chain.send('1', 'open_voyage');
    await record('1');
    chain.horn = NOW - 20;
    chain.send('2', 'sound_horn');
    run();
    await vi.waitFor(async () => expect(await events()).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 1200));
    expect(await events()).toEqual([['1', 'voyage_opened'], ['2', 'horn']]);
  });

  test('takes signatures from the subscription and from the site at once', async () => {
    const { pool, chain, events, run } = await setup();
    run();
    await vi.waitFor(() => expect(chain.onLogs).toBeDefined());
    chain.send('1', 'open_voyage');
    chain.onLogs!({ signature: '1', err: null });
    await vi.waitFor(async () => expect(await events()).toHaveLength(1), 2000);
    chain.send('2', 'add_stake');
    await vi.waitFor(async () => {
      await pool.query(`select pg_notify('sync', '2')`);
      expect(await events()).toHaveLength(2);
    }, 2000);
  });
});
