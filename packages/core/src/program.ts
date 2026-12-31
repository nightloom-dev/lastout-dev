import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import idl from './idl.json' with { type: 'json' };

/** The address of the voyage account: one captain can hold many voyages in one token, told apart by `voyageId`. */
export function voyageAddress(programId: PublicKey, captain: PublicKey, mint: PublicKey, voyageId: bigint): PublicKey {
  const id = Buffer.alloc(8);
  id.writeBigUInt64LE(voyageId);
  return PublicKey.findProgramAddressSync([Buffer.from('voyage'), captain.toBuffer(), mint.toBuffer(), id], programId)[0];
}

/** The first custom error of the program: the captain tried to leave before the crew had its headstart. */
export const PASSENGERS_ABOARD = 6000;

const ASSOCIATED_TOKEN_PROGRAM = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');

/** The associated token account of a wallet or, for the vault, of the voyage. */
export function tokenAddress(owner: PublicKey, mint: PublicKey, tokenProgram: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()], ASSOCIATED_TOKEN_PROGRAM)[0];
}

/** Accounts and arguments go in the order of the IDL, which is built from the program. */
function instruction(programId: PublicKey, name: string, accounts: Record<string, PublicKey>, args: Record<string, bigint> = {}) {
  const ix = idl.instructions.find((x) => x.name === name)!;
  const data = Buffer.alloc(8 + ix.args.length * 8);
  data.set(ix.discriminator);
  ix.args.forEach((arg, i) => {
    if (arg.type === 'u64') data.writeBigUInt64LE(args[arg.name]!, 8 + i * 8);
    else if (arg.type === 'i64') data.writeBigInt64LE(args[arg.name]!, 8 + i * 8);
    else throw new Error(`${name}: no encoder for ${arg.type}`);
  });
  const keys = ix.accounts.map((a) => {
    const pubkey = accounts[a.name];
    if (!pubkey) throw new Error(`${name}: no account ${a.name}`);
    return { pubkey, isSigner: 'signer' in a, isWritable: 'writable' in a };
  });
  return new TransactionInstruction({ programId, keys, data });
}

/** One voyage and the program that owns its token: SPL Token or Token-2022. */
export interface VoyageRef {
  programId: PublicKey;
  captain: PublicKey;
  mint: PublicKey;
  tokenProgram: PublicKey;
  voyageId: bigint;
}

const voyageAccounts = ({ programId, captain, mint, tokenProgram, voyageId }: VoyageRef) => {
  const voyage = voyageAddress(programId, captain, mint, voyageId);
  return {
    captain,
    mint,
    voyage,
    vault: tokenAddress(voyage, mint, tokenProgram),
    captain_token: tokenAddress(captain, mint, tokenProgram),
    token_program: tokenProgram,
    associated_token_program: ASSOCIATED_TOKEN_PROGRAM,
    system_program: SystemProgram.programId,
  };
};

/** `amount` is in the smallest units of the token. */
export function openVoyage(v: VoyageRef, terms: { amount: bigint; headstartSecs: number; maxDurationSecs: number }) {
  return instruction(v.programId, 'open_voyage', voyageAccounts(v), {
    voyage_id: v.voyageId,
    amount: terms.amount,
    headstart_secs: BigInt(terms.headstartSecs),
    max_duration_secs: BigInt(terms.maxDurationSecs),
  });
}

export const addStake = (v: VoyageRef, amount: bigint) => instruction(v.programId, 'add_stake', voyageAccounts(v), { amount });
export const soundHorn = (v: VoyageRef) => instruction(v.programId, 'sound_horn', voyageAccounts(v));
export const withdraw = (v: VoyageRef) => instruction(v.programId, 'withdraw', voyageAccounts(v));
