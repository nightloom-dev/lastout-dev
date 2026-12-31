import { createServer, type Server } from 'node:http';

/** Answers every request with the process status: the host checks it to know the worker is alive. */
export function startHealthServer(port: number): Server {
  return createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  }).listen(port);
}
