import { VibedError } from '@lastout/vibed/cards';

const MAX_ENTRIES = 500;
const PAUSE_SECS = 60;

/**
 * Answers kept in memory. Concurrent requests share one call upstream. After a 429 the upstream is left alone for a
 * while, and the last data is served with its age.
 */
export function createCache() {
  const entries = new Map<string, { value: unknown; at: number }>();
  const running = new Map<string, Promise<unknown>>();
  let pausedUntil = 0;

  return async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<{ value: T; ageSecs: number }> {
    const entry = entries.get(key) as { value: T; at: number } | undefined;
    const old = () => entry && { value: entry.value, ageSecs: Math.floor((Date.now() - entry.at) / 1000) };
    if (entry && Date.now() - entry.at < ttlMs) return old()!;
    if (Date.now() < pausedUntil) {
      if (entry) return old()!;
      throw new VibedError(429, 'RATE_LIMITED', Math.ceil((pausedUntil - Date.now()) / 1000));
    }
    let call = running.get(key) as Promise<T> | undefined;
    if (!call) {
      call = load()
        .then((value) => {
          entries.delete(key);
          entries.set(key, { value, at: Date.now() });
          if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
          return value;
        })
        .finally(() => running.delete(key));
      running.set(key, call);
    }
    try {
      return { value: await call, ageSecs: 0 };
    } catch (error) {
      if (!(error instanceof VibedError && error.status === 429)) throw error;
      pausedUntil = Date.now() + (error.retryAfterSecs ?? PAUSE_SECS) * 1000;
      if (entry) return old()!;
      throw error;
    }
  };
}
