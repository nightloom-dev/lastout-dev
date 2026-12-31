import { PublicKey } from '@solana/web3.js';

/** The address of the voyage account: one captain can hold many voyages in one token, told apart by `voyageId`. */
export function voyageAddress(programId: PublicKey, captain: PublicKey, mint: PublicKey, voyageId: bigint): PublicKey {
  const id = Buffer.alloc(8);
  id.writeBigUInt64LE(voyageId);
  return PublicKey.findProgramAddressSync([Buffer.from('voyage'), captain.toBuffer(), mint.toBuffer(), id], programId)[0];
}

/** The first custom error of the program: the captain tried to leave before the crew had its headstart. */
export const PASSENGERS_ABOARD = 6000;
