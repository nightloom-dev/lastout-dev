import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarketToken } from '../shared/market';
import { Radar } from './radar';

/** There is no DOM to type in: the word lives here, and the radar is called as a function to reach its field. */
const typed = vi.hoisted(() => ({ word: '' }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: () => [typed.word, (word: string) => { typed.word = word; }],
}));

beforeEach(() => { typed.word = ''; });

// More than the radar lists at once, so the last one is reachable only by search.
const tokens: MarketToken[] = Array.from({ length: 10 }, (_, i) => ({ mint: `Mint${i}xyz`, symbol: `TOK${i}`, trendingRank: i }));
const load = { data: tokens, error: '', loadedAt: 0, retry: () => {} };

type Node = ReactElement<{ type?: string; children?: ReactNode; onChange?: (e: { target: { value: string } }) => void }>;
const field = (node: ReactNode): Node | undefined => {
  if (Array.isArray(node)) return node.map(field).find(Boolean);
  if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
  const element = node as Node;
  return element.type === 'input' ? element : field(element.props.children);
};

function search(word: string) {
  field(Radar({ load }))!.props.onChange!({ target: { value: word } });
  return renderToStaticMarkup(<Radar load={load} />);
}
const listed = (html: string) => [...html.matchAll(/aria-label="Launch (\w+)"/g)].map((m) => m[1]);

describe('the search of the radar', () => {
  it('lists the trending tokens until a word is typed', () => {
    expect(listed(renderToStaticMarkup(<Radar load={load} />))).toEqual(tokens.slice(0, 8).map((t) => t.symbol));
  });

  it('finds a token by its ticker or its mint address, whatever the case', () => {
    expect(listed(search(' tok9 '))).toEqual(['TOK9']);
    expect(listed(search('MINT8XYZ'))).toEqual(['TOK8']);
  });

  it('says in words that nothing was found', () => {
    const html = search('nothing');
    expect(listed(html)).toEqual([]);
    expect(html).toContain('The market lists nothing called “nothing”.');
  });
});
