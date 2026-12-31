import { ApiError } from '@lastout/core';
import type { z } from 'zod';

/** Wraps a route: every failure leaves as `{ error: { code, message } }`, and no message or body gets into the log. */
export function route<A extends unknown[]>(handler: (req: Request, ...args: A) => Promise<Response>) {
  return async (req: Request, ...args: A): Promise<Response> => {
    try {
      return await handler(req, ...args);
    } catch (e) {
      if (e instanceof ApiError) return Response.json(e.body, { status: e.status });
      const frames = e instanceof Error ? e.stack?.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 5).join('\n') : '';
      console.error(req.method, new URL(req.url).pathname, e instanceof Error ? e.name : 'unknown error', `\n${frames}`);
      return Response.json(new ApiError(500, 'INTERNAL', 'Something went wrong. Try again.').body, { status: 500 });
    }
  };
}

export async function readBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  const parsed = schema.safeParse(await req.json().catch(() => undefined));
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new ApiError(400, 'BAD_REQUEST', `${issue?.path.join('.') || 'body'}: ${issue?.message ?? 'invalid'}`);
}
