import { ApiError } from '@lastout/core';
import { authNonces } from '@lastout/core/db';
import { randomBytes } from 'node:crypto';
import { getDb } from '../shared/db';
import { limit } from '../shared/rate-limit';
import { requireWallet } from '../shared/session';

const TTL_MS = 10 * 60_000;

/** A link that ties the chat of whoever opens it to the signed-in wallet. It works once and for ten minutes. */
export async function createLink(req: Request) {
  const wallet = requireWallet(req);
  limit(req, 'telegram-link', 10);
  const bot = process.env.TELEGRAM_BOT_NAME;
  if (!bot) throw new ApiError(503, 'BOT_OFF', 'The Telegram bot is not running yet. Until then keep the page of your voyage open: the horn appears there at once.');
  const nonce = randomBytes(24).toString('base64url');
  await getDb().insert(authNonces).values({ nonce, wallet, purpose: 'telegram', expiresAt: new Date(Date.now() + TTL_MS) });
  return Response.json({ url: `https://t.me/${bot}?start=${nonce}` }, { headers: { 'cache-control': 'no-store' } });
}
