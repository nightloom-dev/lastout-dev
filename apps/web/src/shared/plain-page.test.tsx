import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isFramed, PlainHeader, PlainPage } from './plain-page';

const at = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => at.path }));

describe('a screen without a frame', () => {
  beforeEach(() => { at.path = '/no-such-page'; });

  it('keeps its header, its menu and its one column', () => {
    const html = renderToStaticMarkup(<><PlainHeader /><PlainPage className="max-w-7xl py-4" menu={<p>menu</p>}><h1>Not found</h1></PlainPage></>);
    expect(html).toMatch(/^<header /);
    expect(html).toMatch(/<\/header><p>menu<\/p><main class="mx-auto px-4 max-w-7xl py-4"><h1>Not found<\/h1><\/main>$/);
  });
});

it('a screen with a frame gets the whole window and brings its own header', () => {
  at.path = '/how';
  expect(renderToStaticMarkup(<><PlainHeader /><PlainPage className="py-4" menu={<p>menu</p>}><h1>How</h1></PlainPage></>)).toBe('<h1>How</h1>');
});

describe('isFramed', () => {
  it('goes by the first part of the address and by nothing else', () => {
    expect(isFramed('/me', ['me'])).toBe(true);
    expect(isFramed('/me/history', ['me'])).toBe(true);
    expect(isFramed('/menu', ['me'])).toBe(false);
    expect(isFramed('/v/me', ['me'])).toBe(false);
    expect(isFramed('/', [''])).toBe(true);
    expect(isFramed('/me', [''])).toBe(false);
  });

  it('leaves the list of ships to its own frame', () => {
    expect(isFramed('/ships')).toBe(true);
    expect(isFramed('/no-such-page')).toBe(false);
  });
});
