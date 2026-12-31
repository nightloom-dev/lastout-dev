import pg from 'pg';

/**
 * Reads PostgreSQL channels and reconnects forever. `onConnect` runs after every connection: messages sent while it was down
 * are gone, so the reader catches up from the tables there.
 */
export function listen(url: string, channels: string[], onMessage: (channel: string, payload: string) => void, onConnect = () => {}) {
  let stopped = false;
  let client: pg.Client;
  let retry: NodeJS.Timeout;

  const connect = async () => {
    const mine = (client = new pg.Client({ connectionString: url, keepAlive: true }));
    let lost = false;
    const reconnect = () => {
      if (lost || stopped) return;
      lost = true;
      void mine.end().catch(() => {});
      retry = setTimeout(connect, 1000);
    };
    mine.on('error', reconnect).on('end', reconnect);
    mine.on('notification', (n) => onMessage(n.channel, n.payload ?? ''));
    try {
      await mine.connect();
      for (const channel of channels) await mine.query(`listen ${pg.escapeIdentifier(channel)}`);
      onConnect();
    } catch {
      reconnect();
    }
  };
  void connect();

  return async () => {
    stopped = true;
    clearTimeout(retry);
    await client.end().catch(() => {});
  };
}
