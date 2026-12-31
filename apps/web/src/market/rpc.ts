import { rpcInput } from '@lastout/core';
import { readBody } from '../shared/http';
import { limit } from '../shared/rate-limit';
import { callNode } from './node';

/** A launch or an exit takes a dozen calls plus status polling; this leaves room for both. */
export const RPC_CALLS_PER_MINUTE = 120;

/** The browser's door to the node: one allowed method per request. */
export async function proxyRpc(req: Request): Promise<Response> {
  limit(req, 'rpc', RPC_CALLS_PER_MINUTE);
  const answer = await callNode(await readBody(req, rpcInput));
  return new Response(answer, { headers: { 'content-type': 'application/json' } });
}
