import { ApiError } from '@lastout/core';
import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'lastout_session';
const TTL_SECS = 7 * 24 * 3600;

function sign(payload: string) {
  const secret = process.env.SESSION_SECRET ?? '';
  if (secret.length < 32) throw new Error('SESSION_SECRET must have at least 32 characters');
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function readCookie(req: Request, name: string) {
  return req.headers.get('cookie')?.split(/; */).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
}

/** A cookie value nobody can make up or change: `<subject>.<expiry>.<hmac>`. The cookie name is signed too. */
export function signedCookie(name: string, subject: string, maxAge: number) {
  const payload = `${subject}.${Math.floor(Date.now() / 1000) + maxAge}`;
  return cookie(name, `${payload}.${sign(`${name}.${payload}`)}`, maxAge);
}

export function readSignedCookie(req: Request, name: string): string | null {
  const [subject, expiry, mac] = readCookie(req, name)?.split('.') ?? [];
  if (!subject || !expiry || !mac) return null;
  const expected = Buffer.from(sign(`${name}.${subject}.${expiry}`));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return Number(expiry) > Date.now() / 1000 ? subject : null;
}

const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

export const sessionCookie = (wallet: string) => signedCookie(COOKIE, wallet, TTL_SECS);
export const endSessionCookie = () => cookie(COOKIE, '', 0);
/** The wallet of the signed-in user, or null. */
export const sessionWallet = (req: Request) => readSignedCookie(req, COOKIE);

export function requireWallet(req: Request): string {
  const wallet = sessionWallet(req);
  if (!wallet) throw new ApiError(401, 'SIGN_IN_REQUIRED', 'Sign in with your wallet first.');
  return wallet;
}
