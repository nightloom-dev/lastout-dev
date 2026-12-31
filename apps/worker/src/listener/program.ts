import { PublicKey, type VersionedTransactionResponse } from '@solana/web3.js';
import { createHash } from 'node:crypto';

const discriminator = (name: string) => createHash('sha256').update(name).digest().subarray(0, 8);

const INSTRUCTIONS = ([
  ['open_voyage', 'voyage_opened'],
  ['add_stake', 'stake_added'],
  ['sound_horn', 'horn'],
  ['withdraw', 'captain_exited'],
] as const).map(([name, type]) => ({ type, start: discriminator(`global:${name}`) }));

export interface ProgramCall {
  type: (typeof INSTRUCTIONS)[number]['type'];
  /** Unique in the transaction: calls from other programs count too. */
  ixIndex: number;
  accounts: PublicKey[];
}

/**
 * What a successful transaction did to our program. It reads instructions, not the log: a node cuts a long log, so a captain
 * could hide the horn behind other output, while the instructions are always complete.
 */
export function programCalls(tx: VersionedTransactionResponse, programId: PublicKey): ProgramCall[] {
  const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses });
  const all = tx.transaction.message.compiledInstructions.flatMap((ix, i) => [
    { ixIndex: i * 1000, program: ix.programIdIndex, accounts: ix.accountKeyIndexes, data: Buffer.from(ix.data) },
    ...(tx.meta?.innerInstructions?.find((g) => g.index === i)?.instructions ?? []).map((inner, j) => (
      { ixIndex: i * 1000 + j + 1, program: inner.programIdIndex, accounts: inner.accounts, data: fromBase58(inner.data) })),
  ]);
  return all.flatMap(({ ixIndex, program, accounts, data }) => {
    const type = keys.get(program)?.equals(programId) && INSTRUCTIONS.find((x) => data.subarray(0, 8).equals(x.start))?.type;
    return type ? [{ type, ixIndex, accounts: accounts.map((a) => keys.get(a)!) }] : [];
  });
}

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function fromBase58(text: string) {
  const zeros = /^1*/.exec(text)![0].length;
  let n = 0n;
  for (const c of text) n = n * 58n + BigInt(ALPHABET.indexOf(c));
  const hex = n ? n.toString(16) : '';
  return Buffer.concat([Buffer.alloc(zeros), Buffer.from(hex.length % 2 ? `0${hex}` : hex, 'hex')]);
}

const VOYAGE = discriminator('account:Voyage');

/** The `Voyage` account in the field order of the program; null for any other account. */
export function decodeVoyage(data: Buffer) {
  if (data.length < 169 || !data.subarray(0, 8).equals(VOYAGE)) return null;
  const key = (at: number) => new PublicKey(data.subarray(at, at + 32)).toBase58();
  const time = (at: number) => {
    const secs = Number(data.readBigInt64LE(at));
    return secs ? new Date(secs * 1000) : null;
  };
  const [createdAt, maxExpiryAt] = [time(136), time(144)];
  if (!createdAt || !maxExpiryAt) return null;
  const headstartSecs = Number(data.readBigInt64LE(128));
  return {
    captain: key(8),
    mint: key(40),
    voyageId: String(data.readBigUInt64LE(104)),
    initialAmount: String(data.readBigUInt64LE(112)),
    totalStaked: String(data.readBigUInt64LE(120)),
    headstartSecs,
    createdAt,
    maxExpiryAt,
    autoHornAt: new Date(maxExpiryAt.getTime() - headstartSecs * 1000),
    hornAt: time(152),
    closedAt: time(160),
  };
}
