import { expect, test, vi } from 'vitest';
import { listen } from './listen';
import { describeDb, testDb } from './testing';

describeDb('listen', () => {
  test('survives a lost connection and says when to catch up', async () => {
    const { pool, url } = await testDb();
    const [onMessage, onConnect] = [vi.fn(), vi.fn()];
    const stop = listen(url, ['voyage'], onMessage, onConnect);
    await vi.waitFor(() => expect(onConnect).toHaveBeenCalledTimes(1));
    await pool.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and query like 'listen%'`);
    await vi.waitFor(() => expect(onConnect).toHaveBeenCalledTimes(2), 5000);
    await pool.query(`select pg_notify('voyage', 'a')`);
    await vi.waitFor(() => expect(onMessage.mock.calls).toEqual([['voyage', 'a']]));
    await stop();
  });
});
