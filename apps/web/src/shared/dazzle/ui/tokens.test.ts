import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast, PAINT } from '../engine/paints';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const tokens = read('../../../../app/tokens.css');

/** The color behind a token, through any number of names. */
function paint(name: string): string {
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens)?.[1];
  const next = /^var\(--([\w-]+)\)$/.exec(value ?? '')?.[1];
  if (next) return paint(next);
  if (!/^#[0-9a-f]{6}$/i.test(value ?? '')) throw new Error(`--${name} is not a color`);
  return value!;
}

describe('design tokens', () => {
  it('exist wherever a shared class asks for one', () => {
    const css = tokens + read('./system.css') + read('./plastic.css') + read('./frame.css');
    const set = ['left', 'at', 'k', 'pier']; // given by the component that uses the class
    const missing = [...css.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]!)
      .filter((name) => !set.includes(name) && !new RegExp(`--${name}\\s*[:{]`).test(css));
    expect(missing).toEqual([]);
  });

  it.each(Object.entries(PAINT))('hold the same %s as the engine', (name, hex) => {
    const token = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    expect(paint(token).toUpperCase()).toBe(hex);
  });

  it.each([
    ['color-ink', 'color-page'], ['color-ink', 'color-panel'],
    ['color-muted', 'color-page'], ['color-muted', 'color-panel'],
    ['color-accent', 'color-page'], ['color-accent', 'color-panel'], ['color-on-accent', 'color-accent'],
    ['color-ok', 'color-page'], ['color-ok', 'color-panel'],
    ['color-warn', 'color-page'], ['color-warn', 'color-panel'],
    ['color-danger', 'color-panel'],
    ['white', 'red'], ['white', 'ink'], ['white', 'ink-soft'], ['white', 'blue'],
    ['ink', 'pink'], ['ink', 'blush'], ['ink', 'lamp'], ['ink', 'yours'],
    ['white', 'night'], ['white', 'hull-night'], ['white', 'glass'],
    ['fog', 'night'], ['fog', 'glass'], ['yours', 'night'],
  ])('%s can be read on %s', (text, ground) => {
    expect(contrast(paint(text), paint(ground))).toBeGreaterThanOrEqual(4.5);
  });

  it('keep red letters off the page: they would be too faint there', () => {
    expect(contrast(paint('red'), paint('fog'))).toBeLessThan(4.5);
  });
});
