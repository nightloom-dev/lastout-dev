import { syncRequestSchema } from '@lastout/core';
import { expect, test, vi } from 'vitest';
import { HttpError, readBody, route } from './http';

const post = (body: string) => new Request('http://x/api/y?token=1', { method: 'POST', body });

test('a known error keeps its code and status', async () => {
  const res = await route(async () => { throw new HttpError(409, 'BOARDING_CLOSED', 'closed'); })(post(''));
  expect([res.status, await res.json()]).toEqual([409, { error: { code: 'BOARDING_CLOSED', message: 'closed' } }]);
});

test('an unknown error is hidden from the client and its message from the log', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const res = await route(async () => { throw new Error('4242424242424242'); })(post(''));
  expect(res.status).toBe(500);
  expect(JSON.stringify([await res.json(), log.mock.calls])).not.toContain('4242');
  expect(log).toHaveBeenCalledOnce();
});

test.each(['', '{', '{}', '{"signature":"0"}'])('a bad body %j answers 400', async (body) => {
  const res = await route(async (req) => Response.json(await readBody(req, syncRequestSchema)))(post(body));
  expect([res.status, (await res.json()).error.code]).toEqual([400, 'BAD_REQUEST']);
});
