import { ApiError } from '@lastout/core';

export const unavailable = () => new ApiError(502, 'RPC_UNAVAILABLE', 'The Solana node does not answer. Try again.');

/** Parts of the node address that may be a key: providers put it in the query or in the path. */
function secrets(url: URL): string[] {
  return [url.href, url.password, ...url.searchParams.values(), ...url.pathname.split('/')].filter((s) => s.length >= 8);
}

/**
 * Sends one JSON-RPC call to our node and returns the text of its answer with the key cut out. A network error
 * carries the address of the node, so it is replaced and never reaches the client or the log.
 */
export async function callNode(call: object): Promise<string> {
  if (!process.env.RPC_URL) throw new ApiError(503, 'RPC_OFF', 'The site is not connected to Solana yet. Come back later.');
  const url = new URL(process.env.RPC_URL);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(call),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => undefined);
  if (res?.status === 429) throw new ApiError(429, 'RATE_LIMITED', 'The Solana node is busy. Wait a moment.');
  const text = res?.ok ? await res.text().catch(() => undefined) : undefined;
  if (text === undefined) throw unavailable();
  return secrets(url).reduce((out, secret) => out.replaceAll(secret, '***'), text);
}
