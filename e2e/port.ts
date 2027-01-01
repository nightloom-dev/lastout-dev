import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';

/** A port that is free now, chosen by the system: a random number can belong to someone else. */
export async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}
