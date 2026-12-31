'use client';

import { streamEventSchema, type StreamEvent } from '@lastout/core';
import { useCallback, useEffect, useState } from 'react';
import type { Load } from '../shared/use-load';

/** The newest event first; a line that is not an event of ours is dropped. */
export function addEvent(events: StreamEvent[], line: string, keep = 30): StreamEvent[] {
  let json: unknown;
  try {
    json = JSON.parse(line);
  } catch {
    return events;
  }
  const parsed = streamEventSchema.safeParse(json);
  return parsed.success ? [parsed.data, ...events].slice(0, keep) : events;
}

/** The live events of all voyages. The browser reconnects by itself after a failure. */
export function useFeed(): Load<StreamEvent[]> {
  const [state, setState] = useState<{ data?: StreamEvent[]; error: string; loadedAt: number }>({ error: '', loadedAt: 0 });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const source = new EventSource('/api/stream');
    source.onopen = () => setState((last) => ({ data: last.data ?? [], error: '', loadedAt: Date.now() }));
    source.onmessage = (message) => setState((last) => ({ data: addEvent(last.data ?? [], message.data), error: '', loadedAt: Date.now() }));
    source.onerror = () => {
      setState((last) => ({ ...last, error: 'The live feed is not connected.' }));
    };
    return () => source.close();
  }, [attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
