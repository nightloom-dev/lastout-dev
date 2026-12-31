import type { VoyageView } from '@lastout/core';
import { PASSENGERS_ABOARD, voyageAddress, withdraw, type VoyageRef } from '@lastout/core/program';
import { PublicKey, TransactionMessage, VersionedTransaction, type TransactionInstruction } from '@solana/web3.js';
import { api } from '../shared/api';
import { rpc, type Mint } from './chain';
import { toBase64, toUnits, type Sign } from './trade';

/** How often the chain is asked whether the captain may leave: its clock can be behind ours. */
const CHECK_MS = 5_000;
const STATUS_MS = 2_000;
/** A blockhash lives about a minute, so a transaction not seen by then is not coming. */
const STATUS_TRIES = 45;

export function voyageRef(voyage: VoyageView, mint: Mint): VoyageRef {
  const id = process.env.NEXT_PUBLIC_PROGRAM_ID;
  if (!id) throw new Error('The address of the program is not set.');
  return {
    programId: new PublicKey(id),
    captain: new PublicKey(voyage.captain),
    mint: new PublicKey(voyage.mint),
    tokenProgram: new PublicKey(mint.program),
    voyageId: BigInt(voyage.voyageId),
  };
}

export const voyagePda = (ref: VoyageRef) => voyageAddress(ref.programId, ref.captain, ref.mint, ref.voyageId).toBase58();

export function transaction(instruction: TransactionInstruction, payer: PublicKey, recentBlockhash: string) {
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash, instructions: [instruction] });
  return new VersionedTransaction(message.compileToV0Message());
}

export interface Simulation {
  /** Null when the program would accept the transaction. */
  err: unknown;
  logs: string[];
}

/** What `withdraw` by the captain would do now. Nothing is signed or sent, so no wallet is needed. */
export async function simulateWithdraw(ref: VoyageRef): Promise<Simulation> {
  // The node puts its own blockhash in place of this one.
  const tx = transaction(withdraw(ref), ref.captain, PublicKey.default.toBase58());
  const { value } = await rpc<{ value: { err: unknown; logs: string[] | null } }>('simulateTransaction', [
    toBase64(tx.serialize()), { sigVerify: false, replaceRecentBlockhash: true, encoding: 'base64', commitment: 'confirmed' },
  ]);
  return { err: value.err, logs: value.logs ?? [] };
}

export function errorName(err: unknown): string {
  const custom = (err as { InstructionError?: [number, { Custom?: number }] } | null)?.InstructionError?.[1]?.Custom;
  return custom === PASSENGERS_ABOARD ? 'PassengersAboard' : JSON.stringify(err);
}

/** Calls `ready` once a simulated `withdraw` passes; asks again until it does or is stopped. */
export function whenWithdrawWorks(ref: VoyageRef, ready: () => void): () => void {
  let live = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = async () => {
    const passes = await simulateWithdraw(ref).then((s) => s.err === null, () => false);
    if (!live) return;
    if (passes) ready();
    else timer = setTimeout(check, CHECK_MS);
  };
  void check();
  return () => {
    live = false;
    clearTimeout(timer);
  };
}

interface Status { err: unknown; confirmationStatus?: string }

/** Sends a signed transaction, waits until the chain confirms it and tells our server. */
export async function sendSigned(signed: VersionedTransaction): Promise<void> {
  const signature = await rpc<string>('sendTransaction', [
    // What was confirmed a moment ago is not finalized yet: a check against the finalized state would not see it.
    toBase64(signed.serialize()), { encoding: 'base64', preflightCommitment: 'confirmed' },
  ]);
  await confirmed(signature);
  // The listener finds the event anyway; this only spares the wait for it.
  await api('/api/voyages/sync', 'POST', { signature }).catch(() => {});
}

/** Waits until the chain confirms a sent transaction; throws if it refuses it or does not show it in time. */
export async function confirmed(signature: string): Promise<void> {
  for (let attempt = 0; attempt < STATUS_TRIES; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, STATUS_MS));
    // A status that cannot be read now is asked again: the transaction is already sent.
    const status = await rpc<{ value: (Status | null)[] }>('getSignatureStatuses', [[signature]]).then((s) => s.value[0], () => null);
    if (status?.err) throw new Error('The chain refused the transaction.');
    if (status && status.confirmationStatus !== 'processed') return;
  }
  throw new Error('The transaction is not confirmed. Check the wallet before trying again.');
}

/** Signs one instruction of the program with the captain's wallet and sends it. */
export async function sendCaptain(instruction: TransactionInstruction, captain: PublicKey, sign: Sign): Promise<void> {
  const { value } = await rpc<{ value: { blockhash: string } }>('getLatestBlockhash', [{ commitment: 'confirmed' }]);
  await sendSigned(await sign(transaction(instruction, captain, value.blockhash)));
}

/** The typed amount as base units of the token; null unless it is positive and on the captain's wallet. */
export function stakeUnits(text: string, { decimals, multiplier }: Mint, held: string): bigint | null {
  let units = toUnits(text, decimals);
  if (units !== null && multiplier !== 1) units = BigInt(Math.floor(Number(units) / multiplier));
  return units !== null && units > 0n && units <= BigInt(held) ? units : null;
}
