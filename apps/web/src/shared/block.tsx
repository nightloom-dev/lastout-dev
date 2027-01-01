import type { ReactNode } from 'react';
import { Button, ErrorText, Panel } from './ui';
import type { Load } from './use-load';

interface StatesProps<T> {
  load: Load<T>;
  /** Shown instead of the content when there is nothing to list. */
  empty?: ReactNode;
  isEmpty?: (data: T) => boolean;
  /** Class of everything that is said above the content or in place of it. */
  said?: string;
  children: (data: T) => ReactNode;
}

/** What was loaded, with its loading, empty and failure states. */
export function LoadStates<T>({ load, empty, isEmpty, said = '', children }: StatesProps<T>) {
  const { data, error, loadedAt, stale, retry } = load;
  const parsed = () => {
    if (data === undefined) return error ? null : <p role="status" className={`text-muted ${said}`}>Loading…</p>;
    return isEmpty?.(data) ? <div className={`text-muted ${said}`}>{empty}</div> : children(data);
  };
  return (
    <>
      {error && (
        <div className={`mb-3 flex flex-col items-start gap-2 ${said}`}>
          <ErrorText>⚠ {error}</ErrorText>
          <Button onClick={retry}>Retry</Button>
        </div>
      )}
      {data !== undefined && (error || stale) && (
        <p className={`mb-3 text-muted ${said}`}>Showing data from {new Date(loadedAt).toLocaleTimeString('en-US')}.</p>
      )}
      {parsed()}
    </>
  );
}

interface BlockProps<T> extends StatesProps<T> {
  title: string;
  /** For a block that already stands on the pier: no plate of its own, and its name is only heard. */
  plain?: boolean;
}

/** A named region of a page with its loading, empty and failure states. */
export function Block<T>({ title, plain, ...states }: BlockProps<T>) {
  return (
    <div className="min-w-0">
      <Panel title={title} plain={plain}><LoadStates {...states} /></Panel>
    </div>
  );
}
