import type { ApiError, ErrorCode } from '@lastout/core';
import type { z } from 'zod';

/** Thrown anywhere in a route; `route` turns it into the answer. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: ErrorCode, message: string) {
    super(message);
  }
}

const errorResponse = (e: HttpError) =>
  Response.json({ error: { code: e.code, message: e.message } } satisfies ApiError, { status: e.status });

/** Wraps a route: every failure leaves as `{ error: { code, message } }`, and no message or body gets into the log. */
export function route<A extends unknown[]>(handler: (req: Request, ...args: A) => Promise<Response>) {
  return async (req: Request, ...args: A): Promise<Response> => {
    try {
      return await handler(req, ...args);
    } catch (e) {
      if (e instanceof HttpError) return errorResponse(e);
      const frames = e instanceof Error ? e.stack?.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 5).join('\n') : '';
      console.error(req.method, new URL(req.url).pathname, e instanceof Error ? e.name : 'unknown error', `\n${frames}`);
      return errorResponse(new HttpError(500, 'INTERNAL', 'Something went wrong. Try again.'));
    }
  };
}

export async function readBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  const parsed = schema.safeParse(await req.json().catch(() => undefined));
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new HttpError(400, 'BAD_REQUEST', `${issue?.path.join('.') || 'body'}: ${issue?.message ?? 'invalid'}`);
}
