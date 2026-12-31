import { callNode, unavailable } from './node';

/** The account where the network keeps the time of the current block: the same clock the program reads. */
const CLOCK = 'SysvarC1ock11111111111111111111111111111111';
const CACHE_MS = 1_500;

let cached: { at: number; time: Promise<string> } | undefined;

async function readClock(): Promise<string> {
  const answer = await callNode({
    jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [CLOCK, { encoding: 'base64', commitment: 'confirmed' }],
  });
  // A refusal of the node comes as a successful answer without a result.
  const data: string | undefined = JSON.parse(answer).result?.value?.data[0];
  if (!data) throw unavailable();
  // `unix_timestamp` follows four 8-byte fields of the Clock sysvar.
  return new Date(Number(Buffer.from(data, 'base64').readBigInt64LE(32)) * 1000).toISOString();
}

/** The time of the last block as an ISO string; all requests within the cache window share one call to the node. */
export function chainTime(): Promise<string> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.time;
  const time = readClock();
  cached = { at: Date.now(), time };
  // A slow call may fail after a newer one has taken its place in the cache.
  time.catch(() => { if (cached?.time === time) cached = undefined; });
  return time;
}
