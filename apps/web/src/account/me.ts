import { profileRequestSchema } from '@lastout/core';
import { users } from '@lastout/core/db';
import { and, eq, ne } from 'drizzle-orm';
import { getDb } from '../shared/db';
import { HttpError, readBody } from '../shared/http';
import { requireWallet } from '../shared/session';

export async function me(req: Request) {
  const [user] = await getDb().select().from(users).where(eq(users.wallet, requireWallet(req)));
  if (!user) throw new HttpError(401, 'UNAUTHORIZED', 'Sign in with your wallet first.');
  return Response.json({
    wallet: user.wallet, handle: user.handle, liveCardAllowed: user.liveCardAllowed, telegramLinked: user.tgChatId !== null,
  });
}

export async function updateMe(req: Request) {
  const wallet = requireWallet(req);
  const { handle } = await readBody(req, profileRequestSchema);
  const [taken] = await getDb().select().from(users).where(and(eq(users.handle, handle), ne(users.wallet, wallet)));
  if (taken) throw new HttpError(409, 'HANDLE_TAKEN', 'This name is taken.');
  await getDb().update(users).set({ handle }).where(eq(users.wallet, wallet));
  return me(req);
}
