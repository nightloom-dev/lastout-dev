import { ApiError } from '@lastout/core';

// In memory: there is one web process.
const hits = new Map<string, { count: number; resetAt: number }>();

/** At most `max` calls per window for one key and caller: the IP, unless `who` names a wallet. */
export function limit(req: Request, key: string, max: number, windowMs = 60_000, who?: string) {
  const now = Date.now();
  if (hits.size > 10_000) for (const [k, h] of hits) if (h.resetAt <= now) hits.delete(k);
  // Fly.io sets this header itself; a client cannot.
  const id = `${key}:${who ?? req.headers.get('fly-client-ip') ?? 'local'}`;
  const hit = hits.get(id);
  if (!hit || hit.resetAt <= now) hits.set(id, { count: 1, resetAt: now + windowMs });
  else if (++hit.count > max) throw new ApiError(429, 'RATE_LIMITED', 'Too many requests. Wait a minute.');
}
