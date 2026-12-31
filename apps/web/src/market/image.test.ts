import type { IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { readImage } from './image';

const reply = (statusCode: number, headers: Record<string, string>, body = 'png') =>
  Object.assign(Readable.from([Buffer.from(body)]), { statusCode, headers }) as unknown as IncomingMessage;

describe('readImage', () => {
  it('follows a redirect to a picture', async () => {
    const request = vi.fn(async (url: URL) =>
      url.pathname === '/a' ? reply(302, { location: '/b' }) : reply(200, { 'content-type': 'image/PNG; q=1' }));
    expect(await readImage('https://img.example/a', request)).toEqual({ type: 'image/png', bytes: new Uint8Array(Buffer.from('png')) });
    expect(String(request.mock.calls[1]![0])).toBe('https://img.example/b');
  });

  it('refuses scripts, pages, errors, endless redirects and large files', async () => {
    const answers = [
      reply(200, { 'content-type': 'image/svg+xml' }),
      reply(200, { 'content-type': 'text/html' }),
      reply(404, { 'content-type': 'image/png' }),
      reply(200, { 'content-type': 'image/png' }, 'x'.repeat(1_000_001)),
    ];
    for (const res of answers) expect(await readImage('https://img.example/a', async () => res)).toBeNull();
    expect(await readImage('https://img.example/a', async () => reply(301, { location: '/a' }))).toBeNull();
  });

  it.each([
    'http://img.example/a.png', 'https://127.0.0.1/', 'https://10.1.2.3/', 'https://169.254.169.254/latest', 'https://[::1]/',
    'https://[::ffff:127.0.0.1]/', 'https://[fdaa::3]/', 'https://localhost/', 'not a url',
  ])('does not connect to %s', async (url) => {
    expect(await readImage(url)).toBeNull();
  });
});
