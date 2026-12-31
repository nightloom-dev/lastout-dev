'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export interface Load<T> {
  data?: T;
  /** Set when the latest request failed; `data` then holds the last good answer. */
  error: string;
  /** When `data` arrived, by the clock of the browser. */
  loadedAt: number;
  retry: () => void;
}

/** Reads one of our routes and reads it again every `refreshMs`. */
export function useLoad<T>(path: string, parse: (json: unknown) => T, refreshMs = 15_000): Load<T> {
  const [state, setState] = useState<{ data?: T; error: string; loadedAt: number }>({ error: '', loadedAt: 0 });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const read = () => api<unknown>(path).then(parse).then(
      (data) => { if (live) setState({ data, error: '', loadedAt: Date.now() }); },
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
