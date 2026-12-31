import { nonceRequestSchema, verifyRequestSchema } from '@lastout/core';
import { users } from '@lastout/core/db';
import { getDb } from '../shared/db';
import { readBody } from '../shared/http';
import { limit } from '../shared/rate-limit';
import { endSessionCookie, sessionCookie } from '../shared/session';
import { checkProof, createNonce } from '../shared/wallet-proof';

export async function nonce(req: Request) {
  limit(req, 'nonce', 20);
  const { wallet, purpose } = await readBody(req, nonceRequestSchema);
  return Response.json(await createNonce(getDb(), wallet, purpose));
}

export async function login(req: Request) {
  const proof = await readBody(req, verifyRequestSchema);
  await checkProof(getDb(), 'login', proof);
  await getDb().insert(users).values({ wallet: proof.wallet }).onConflictDoNothing();
  return Response.json({ wallet: proof.wallet }, { headers: { 'set-cookie': sessionCookie(proof.wallet) } });
}

export async function logout() {
  return new Response(null, { status: 204, headers: { 'set-cookie': endSessionCookie() } });
}
