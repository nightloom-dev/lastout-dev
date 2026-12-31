import { addStake, openVoyage, soundHorn, voyageAddress, withdraw } from '@lastout/core/program';
import { Keypair, PublicKey, TransactionMessage, VersionedTransaction, type VersionedTransactionResponse } from '@solana/web3.js';
import { expect, test } from 'vitest';
import idl from '../../../../packages/core/src/idl.json' with { type: 'json' };
import { decodeVoyage, programCalls } from './program';

// The listener reads raw bytes, so these tests tie it to the IDL: a renamed instruction or a moved field turns them red.
const [captain, mint, tokenProgram] = Array.from({ length: 3 }, () => Keypair.generate().publicKey) as [PublicKey, PublicKey, PublicKey];
const programId = new PublicKey(idl.address);
const voyage = { programId, captain, mint, tokenProgram, voyageId: 7n };

test('recognizes every instruction of the program and finds the voyage in it', () => {
  const instructions = [openVoyage(voyage, { amount: 5n, headstartSecs: 60, maxDurationSecs: 900 }), addStake(voyage, 5n), soundHorn(voyage), withdraw(voyage)];
  expect(instructions).toHaveLength(idl.instructions.length);
  const message = new TransactionMessage({ payerKey: captain, recentBlockhash: PublicKey.default.toBase58(), instructions }).compileToV0Message();
  const tx = { transaction: new VersionedTransaction(message), meta: { innerInstructions: [] } } as unknown as VersionedTransactionResponse;
  const calls = programCalls(tx, programId);
  expect(calls.map((c) => [c.type, c.ixIndex])).toEqual([['voyage_opened', 0], ['stake_added', 1000], ['horn', 2000], ['captain_exited', 3000]]);
  const pda = voyageAddress(programId, captain, mint, 7n);
  for (const call of calls) expect(call.accounts.some((a) => a.equals(pda))).toBe(true);
});

test('decodes the account in the field order of the IDL', () => {
  const values: Record<string, PublicKey | bigint | number> = {
    captain, mint, token_program: tokenProgram, voyage_id: 7n, initial_amount: 500n, total_staked: 900n, headstart_secs: 60n,
    created_at: 1000n, max_expiry_ts: 4600n, horn_ts: 2000n, closed_at: 2060n, bump: 255,
  };
  const fields = idl.types.find((t) => t.name === 'Voyage')!.type.fields;
  const bytes = fields.map(({ name }) => {
    const value = values[name];
    if (value instanceof PublicKey) return value.toBuffer();
    if (typeof value === 'number') return Buffer.from([value]);
    const word = Buffer.alloc(8);
    word.writeBigInt64LE(value!);
    return word;
  });
  const data = Buffer.concat([Buffer.from(idl.accounts.find((a) => a.name === 'Voyage')!.discriminator), ...bytes]);
  expect(decodeVoyage(data)).toEqual({
    captain: captain.toBase58(), mint: mint.toBase58(), voyageId: '7', initialAmount: '500', totalStaked: '900', headstartSecs: 60,
    createdAt: new Date(1000_000), maxExpiryAt: new Date(4600_000), autoHornAt: new Date(4540_000), hornAt: new Date(2000_000), closedAt: new Date(2060_000),
  });
});
