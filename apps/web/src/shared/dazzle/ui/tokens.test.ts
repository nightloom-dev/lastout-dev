import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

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

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(text: string, ground: string): number {
  const [dark, light] = [luminance(paint(text)), luminance(paint(ground))].sort((a, b) => a - b);
  return (light! + 0.05) / (dark! + 0.05);
}

describe('design tokens', () => {
  it('exist wherever a shared class asks for one', () => {
    const css = tokens + read('./system.css');
    const set = ['left', 'at']; // given by the component that uses the class
    const missing = [...css.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]!)
      .filter((name) => !set.includes(name) && !new RegExp(`--${name}\\s*[:{]`).test(css));
    expect(missing).toEqual([]);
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
    expect(contrast(text, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it('keep red letters off the page: they would be too faint there', () => {
    expect(contrast('red', 'fog')).toBeLessThan(4.5);
  });
});
