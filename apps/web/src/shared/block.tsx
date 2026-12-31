import type { ReactNode } from 'react';
import { Button, ErrorText, Panel } from './ui';
import type { Load } from './use-load';

interface Props<T> {
  title: string;
  load: Load<T>;
  /** Shown instead of the content when there is nothing to list. */
  empty?: ReactNode;
  isEmpty?: (data: T) => boolean;
  children: (data: T) => ReactNode;
}

/** A named region of a page with its loading, empty and failure states. */
export function Block<T>({ title, load, empty, isEmpty, children }: Props<T>) {
  const { data, error, loadedAt, retry } = load;
  const parsed = () => {
    if (data === undefined) return error ? null : <p role="status" className="text-muted">Loading…</p>;
    return isEmpty?.(data) ? <div className="text-muted">{empty}</div> : children(data);
  };
  return (
    <section aria-label={title} className="min-w-0">
      <Panel title={title}>
        {error && (
          <div className="mb-3 flex flex-col items-start gap-2">
            <ErrorText>⚠ {error}</ErrorText>
            {data !== undefined && <p className="text-muted">Showing data from {new Date(loadedAt).toLocaleTimeString('en-US')}.</p>}
            <Button onClick={retry}>Retry</Button>
          </div>
        )}
        {parsed()}
      </Panel>
    </section>
  );
}
