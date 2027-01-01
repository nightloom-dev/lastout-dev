import { STOCK_MINTS, USDC_MINT } from '@lastout/core';
import { voyages } from '@lastout/core/db';
import { voyageAddress } from '@lastout/core/program';
import { Keypair, PublicKey } from '@solana/web3.js';
import { randomInt } from 'node:crypto';
import idl from '../packages/core/src/idl.json' with { type: 'json' };
import { withDb } from './db';

// What the fake node, the seed and the scenarios agree on. The keys are fixed and hold nothing on a real chain.
const key = (n: number) => Keypair.fromSeed(Buffer.alloc(32, n));
export const PROGRAM_ID = new PublicKey(idl.address);
export const TEST_WALLET = key(7);
export const FEE_WALLET = key(8).publicKey.toBase58();
const OTHER_CAPTAIN = key(9).publicKey;

/** The market lists these tokens; NKE is a real stock with its recorded mint, a scaled Token-2022. A voyage is found on the home page by the symbol of its token. */
export const TOKENS = {
  Steady: key(11), Horn: key(12), Ashore: key(13), Aboard: key(14), Maiden: key(15), Leaving: key(16),
  NKE: { publicKey: new PublicKey(STOCK_MINTS.NKE) },
};
export type TokenName = keyof typeof TOKENS;
export const mintOf = (name: TokenName) => TOKENS[name].publicKey.toBase58();

/** The fields of a voyage account as the IDL names them, in decimal strings and addresses. */
export type VoyageFields = Record<string, string>;
/** What a scenario can put on the fake chain. Balances are in base units. */
export interface ChainState {
  voyages?: Record<string, VoyageFields>;
  balances?: { owner: string; mint: string; amount: string }[];
}

async function putOnChain(state: ChainState): Promise<void> {
  const res = await fetch(`${process.env.RPC_URL}/state`, { method: 'POST', body: JSON.stringify(state) });
  if (!res.ok) throw new Error(`the fake node refused the state: ${res.status}`);
}

/** Sets how much of a token the test wallet holds, and gives it dollars to trade with. */
export const setHoldings = (name: TokenName, amount: string) => putOnChain({
  balances: [
    { owner: TEST_WALLET.publicKey.toBase58(), mint: mintOf(name), amount },
    { owner: TEST_WALLET.publicKey.toBase58(), mint: USDC_MINT, amount: '1000000000' },
  ],
});

const STAKE = '1000000000';
/** Seconds: how long ago the voyage began and the horn sounded, and how long the crew has after the horn. */
const VOYAGES = {
  Steady: { captain: OTHER_CAPTAIN, age: 600, hornAge: null, headstart: 600, holdings: '0' },
  Horn: { captain: TEST_WALLET.publicKey, age: 3600, hornAge: 5, headstart: 600, holdings: '0' },
  Ashore: { captain: TEST_WALLET.publicKey, age: 3600, hornAge: 300, headstart: 60, holdings: '0' },
  Aboard: { captain: OTHER_CAPTAIN, age: 600, hornAge: null, headstart: 600, holdings: '50000000' },
  Leaving: { captain: OTHER_CAPTAIN, age: 3600, hornAge: 5, headstart: 600, holdings: '50000000' },
  NKE: { captain: OTHER_CAPTAIN, age: 600, hornAge: null, headstart: 600, holdings: '0' },
};
export type VoyageName = keyof typeof VOYAGES;

/**
 * Starts one more voyage, on the chain and in the database, and resets what the test wallet holds of its token.
 * The home page shows the newest first, so a scenario that changes a voyage begins with its own.
 */
export async function seedVoyage(name: VoyageName): Promise<string> {
  const { captain, age, hornAge, headstart, holdings } = VOYAGES[name];
  const mint = TOKENS[name].publicKey;
  const voyageId = BigInt(randomInt(2 ** 47));
  const pda = voyageAddress(PROGRAM_ID, captain, mint, voyageId).toBase58();
  const now = Math.floor(Date.now() / 1000);
  const createdAt = now - age;
  const maxExpiry = createdAt + 86_400;
  const hornTs = hornAge === null ? 0 : now - hornAge;
  await setHoldings(name, holdings);
  await putOnChain({
    voyages: {
      [pda]: {
        captain: captain.toBase58(), mint: mint.toBase58(), voyage_id: String(voyageId), initial_amount: STAKE, total_staked: STAKE,
        headstart_secs: String(headstart), created_at: String(createdAt), max_expiry_ts: String(maxExpiry), horn_ts: String(hornTs), closed_at: '0',
      },
    },
    balances: [{ owner: pda, mint: mint.toBase58(), amount: STAKE }],
  });
  const date = (seconds: number) => new Date(seconds * 1000);
  await withDb(async (db) => {
    await db.insert(voyages).values({
      pda, voyageId: String(voyageId), captain: captain.toBase58(), mint: mint.toBase58(), mode: name === 'NKE' ? 'conviction' : 'blitz',
      initialAmount: STAKE, totalStaked: STAKE, headstartSecs: headstart, createdAt: date(createdAt), maxExpiryAt: date(maxExpiry),
      hornAt: hornTs ? date(hornTs) : null, autoHornAt: date(maxExpiry - headstart), entryPrice: '0.01',
    });
  });
  return pda;
}
