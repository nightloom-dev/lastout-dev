import { lookup } from 'node:dns';
import type { IncomingMessage } from 'node:http';
import { get } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const MAX_BYTES = 1_000_000;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 5_000;
// No SVG: it can carry scripts, and it would be served from our own origin.
const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'];

const closed = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const) closed.addSubnet(net, bits);
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
closed.addSubnet('2002::', 16, 'ipv6');

const isPublic = (ip: string) =>
  isIP(ip) === 4 ? !closed.check(ip) : globalV6.check(ip, 'ipv6') && !closed.check(ip, 'ipv6');

// The address is checked at the moment of connecting, so a name cannot resolve to our network in between.
const publicLookup: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, found) => {
    const first = found?.[0];
    if (error || !first || !found.every((a) => isPublic(a.address))) return done(error ?? new Error('not a public address'), '');
    if (options.all) done(null, found);
    else done(null, first.address, first.family);
  });
};

type Get = (url: URL) => Promise<IncomingMessage>;
const getPublic: Get = (url) =>
  new Promise((resolve, reject) => {
    // An address written in the URL itself is never looked up.
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (url.protocol !== 'https:' || (isIP(host) && !isPublic(host))) return reject(new Error('not a public https address'));
    get(url, { lookup: publicLookup, signal: AbortSignal.timeout(TIMEOUT_MS) }, resolve).on('error', reject);
  });

export interface Image {
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
}

/** A picture from a URL that a token creator chose, or null when it is not safe to pass on. */
export async function readImage(source: string, request: Get = getPublic): Promise<Image | null> {
  try {
    let url = new URL(source);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await request(url);
      const { location } = res.headers;
      if (res.statusCode! >= 300 && res.statusCode! < 400 && location) {
        res.destroy();
        url = new URL(location, url);
        continue;
      }
      const type = res.headers['content-type']?.split(';')[0]?.trim().toLowerCase() ?? '';
      if (res.statusCode !== 200 || !TYPES.includes(type)) {
        res.destroy();
        return null;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of res) {
        size += (chunk as Buffer).length;
        if (size > MAX_BYTES) return null; // leaving the loop closes the response
        chunks.push(chunk as Buffer);
      }
      return { type, bytes: new Uint8Array(Buffer.concat(chunks)) };
    }
    return null;
  } catch {
    return null;
  }
}
