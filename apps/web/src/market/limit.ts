const WINDOW_MS = 60_000;

/** At most `max` requests a minute from one address. The counters of a past minute are dropped. */
export function createIpLimit(max: number) {
  const counts = new Map<string, number>();
  let window = 0;
  /** Seconds to wait, or 0 when the request may pass. */
  return (request: Request): number => {
    const now = Date.now();
    if (Math.floor(now / WINDOW_MS) !== window) {
      window = Math.floor(now / WINDOW_MS);
      counts.clear();
    }
    // Fly sets its own header; the last forwarded address is the one the nearest proxy saw, the rest the client can forge.
    const ip = request.headers.get('fly-client-ip') ?? request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'local';
    const count = (counts.get(ip) ?? 0) + 1;
    counts.set(ip, count);
    return count > max ? Math.ceil((WINDOW_MS - (now % WINDOW_MS)) / 1000) : 0;
  };
}
