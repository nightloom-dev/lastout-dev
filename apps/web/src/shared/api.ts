import type { ErrorBody } from '@lastout/core';

/** Calls our own API from the browser. Throws an error with a text that can be shown as it is. */
export async function api<T>(
  path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: object, onResponse?: (res: Response) => void,
  headers?: Record<string, string>,
): Promise<T> {
  const res = await fetch(path, { method, headers, body: body && JSON.stringify(body) }).catch(() => null);
  if (!res) throw new Error('No connection. Try again.');
  onResponse?.(res);
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new Error((json as ErrorBody | null)?.error.message ?? 'Something went wrong. Try again.');
  return json as T;
}
