import { ApiError, APP_NAME, type noncePurpose } from '@lastout/core';
import { authNonces } from '@lastout/core/db';
import { PublicKey } from '@solana/web3.js';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { createPublicKey, randomBytes, verify } from 'node:crypto';
import type { z } from 'zod';
import type { Db } from './db';

type Purpose = z.infer<typeof noncePurpose>;
const NONCE_TTL_MS = 5 * 60_000;
const PURPOSE_TEXT: Record<Purpose, string> = {
  login: 'Sign in.',
  card_details: 'Show the details or the wallet link of my virtual card once.',
};

// The purpose is a part of the signed text: a signature given for one action does not open another.
const message = (n: { wallet: string; purpose: Purpose; nonce: string; expiresAt: Date }) =>
  `${APP_NAME}: ${PURPOSE_TEXT[n.purpose]}\nThis is not a transaction and costs nothing.\n\n`
  + `Wallet: ${n.wallet}\nNonce: ${n.nonce}\nExpires: ${n.expiresAt.toISOString()}`;

export async function createNonce(db: Db, wallet: string, purpose: Purpose) {
  await db.delete(authNonces).where(lt(authNonces.expiresAt, sql`now() - interval '1 day'`));
  const row = { nonce: randomBytes(24).toString('base64url'), wallet, purpose, expiresAt: new Date(Date.now() + NONCE_TTL_MS) };
  await db.insert(authNonces).values(row);
  return { nonce: row.nonce, message: message(row) };
}

/** Spends the nonce and checks the signature. The nonce is gone even when the signature is wrong. */
export async function checkProof(db: Db, purpose: Purpose, proof: { wallet: string; nonce: string; signature: string }) {
  const [row] = await db.update(authNonces).set({ usedAt: sql`now()` })
    .where(and(eq(authNonces.nonce, proof.nonce), eq(authNonces.wallet, proof.wallet), eq(authNonces.purpose, purpose),
      isNull(authNonces.usedAt), gt(authNonces.expiresAt, sql`now()`)))
    .returning();
  if (!row || !isSigned(message({ ...row, purpose }), proof.wallet, proof.signature)) {
    throw new ApiError(401, 'BAD_SIGNATURE', 'The signature does not match or has expired. Sign again.');
  }
}

/** The fixed DER header of an Ed25519 public key: Node takes no raw keys. */
const ED25519_HEADER = Buffer.from('302a300506032b6570032100', 'hex');

function isSigned(text: string, wallet: string, signature: string) {
  try {
    const key = createPublicKey({ key: Buffer.concat([ED25519_HEADER, new PublicKey(wallet).toBytes()]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(text), key, Buffer.from(signature, 'base64'));
  } catch {
    return false; // not a valid address
  }
}
