'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ErrorBody } from '@lastout/core';

export interface Load<T> {
  data?: T;
  /** Set when the latest request failed; `data` then holds the last good answer. */
  error: string;
  /** When `data` was fetched from its source, by the clock of the browser. */
  loadedAt: number;
  /** Set when our server answered with data older than it normally keeps, for example while the market limits us. */
  stale?: boolean;
  retry: () => void;
}

// The longest our routes normally keep market data is 10 seconds; the rest is slack for a slow request.
const STALE_AFTER_SECS = 15;

/** Like `api`, but also reads the `Age` header, which says how old the data of a successful answer is. */
export async function readAged(path: string): Promise<{ json: unknown; loadedAt: number; stale: boolean }> {
  const res = await fetch(path).catch(() => null);
  if (!res) throw new Error('No connection. Try again.');
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new Error((json as ErrorBody | null)?.error.message ?? 'Something went wrong. Try again.');
  const ageSecs = Number(res.headers.get('age') ?? 0) || 0;
  return { json, loadedAt: Date.now() - ageSecs * 1000, stale: ageSecs > STALE_AFTER_SECS };
}

/** Reads one of our routes and reads it again every `refreshMs`. */
export function useLoad<T>(path: string, parse: (json: unknown) => T, refreshMs = 15_000): Load<T> {
  const [state, setState] = useState<{ data?: T; error: string; loadedAt: number; stale?: boolean }>({ error: '', loadedAt: 0 });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const read = () => readAged(path).then(({ json, ...age }) => ({ data: parse(json), ...age })).then(
      (answer) => { if (live) setState({ ...answer, error: '' }); },
      (e: Error) => { if (live) setState((last) => ({ ...last, error: e.message })); },
    );
    void read();
    const timer = setInterval(read, refreshMs);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [path, parse, refreshMs, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
