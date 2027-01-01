import type { ReactElement, ReactNode } from 'react';

/** A component is called as a function in these tests, so its state lives in these slots: there is no DOM to press buttons in. */
export const react = { slots: [] as unknown[], next: 0, changed: false };

/** React for such a call: the state is kept in the slots, and effects do not run. */
export const inSlots = (real: typeof import('react')) => ({
  ...real,
  useEffect: () => {},
  useCallback: (run: unknown) => run,
  useRef: () => ({ current: null }),
  useState: (first: unknown) => {
    const i = react.next++;
    if (!(i in react.slots)) react.slots[i] = first;
    return [react.slots[i], (value: unknown) => {
      react.changed ||= react.slots[i] !== value;
      react.slots[i] = value;
    }];
  },
});

/** The props of everything the component shows now, outermost first. `data` is what a block hands to its content. */
export function shownBy<P>(render: () => ReactNode, data?: unknown): P[] {
  let tree: ReactNode;
  do {
    react.next = 0;
    react.changed = false;
    tree = render();
  } while (react.changed);
  const walk = (node: unknown): P[] => {
    if (Array.isArray(node)) return node.flatMap(walk);
    if (typeof node === 'function') return walk(node(data));
    if (!node || typeof node !== 'object') return [];
    const { props } = node as ReactElement<P & { pier?: ReactNode; children?: ReactNode }>;
    return [props, ...walk(props.pier), ...walk(props.children)];
  };
  return walk(tree);
}
