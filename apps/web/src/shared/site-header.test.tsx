import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Header } from './dazzle/ui/Header';
import { linksFor } from './site-header';

const current = (path: string) => linksFor(path).filter((l) => l.current).map((l) => l.name);

describe('the header', () => {
  it.each([
    ['/', 'Voyages'], ['/v/So11111111111111111111111111111111111111112', 'Voyages'], ['/ships', 'Ships'], ['/launch', 'Launch'],
    ['/captains', 'Captains'], ['/c/genesis', 'Captains'], ['/cards', 'Cards'],
    ['/scan', 'Scanner'], ['/scan/So11111111111111111111111111111111111111112', 'Scanner'], ['/me', 'Earnings'], ['/how', 'How it works'],
  ])('on %s marks %s and nothing else', (path, name) => {
    expect(current(path)).toEqual([name]);
  });

  it('marks nothing on a page that is not in it', () => {
    expect(current('/nowhere')).toEqual([]);
  });

  it('leads home by the name of the product and says which page is open', () => {
    const html = renderToStaticMarkup(<Header links={linksFor('/cards')} />);
    expect(html).toMatch(/<a class="brand" href="\/"><svg[^>]*role="img" aria-label="LastOut"/);
    expect(html.match(/<a aria-current="page"[^>]*>[^<]*/g)).toEqual(['<a aria-current="page" href="/cards">Cards']);
  });
});
