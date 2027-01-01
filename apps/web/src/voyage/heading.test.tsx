import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { withPaid } from './chart';
import { gainOf, Heading, Verdict } from './heading';
import { now, voyage } from './voyage.fixture';

const paid = { ...voyage, entryPrice: '0.00002', impactBps: 160 };

describe('the price against the captain’s', () => {
  it('is a share of what the captain paid, and is not made up when a price is missing', () => {
    expect(gainOf(paid, 0.000022)).toBeCloseTo(0.1);
    expect(gainOf(paid, 0.000018)).toBeCloseTo(-0.1);
    expect(gainOf(paid, undefined)).toBeNull();
    expect(gainOf(voyage, 0.000022)).toBeNull();
    expect(gainOf({ ...voyage, entryPrice: '0' }, 0.000022)).toBeNull();
  });

  it('keeps the line of the captain on the chart', () => {
    const seen = { priceRange: { minValue: 5, maxValue: 8 } };
    expect(withPaid(seen, 2)?.priceRange).toEqual({ minValue: 2, maxValue: 8 });
    expect(withPaid(seen, 9)?.priceRange).toEqual({ minValue: 5, maxValue: 9 });
    expect(withPaid(seen, undefined)).toBe(seen);
    expect(withPaid(null, 2)).toBeNull();
  });
});

describe('the heading', () => {
  const token = { mint: 'Mint', symbol: 'Bonk', change24h: -6.1, volume24h: null };

  it('says only what the market reported', () => {
    const html = renderToStaticMarkup(<Heading name="Bonk" symbol price={0.000018} gain={-0.1} kind="token" token={token} />);
    expect(html).toContain('aria-label="Bonk"');
    expect(html).toContain('BONK');
    expect(html).toContain('down 10.0% since the lock');
    expect(html).toContain('−6.1%');
    expect(html).not.toContain('Volume');
  });

  it('does not change the letters of an address, or show a price nobody gave', () => {
    const html = renderToStaticMarkup(<Heading name="So11…1aB2" symbol={false} gain={null} kind="token" />);
    expect(html).toContain('>So11…1aB2<');
    expect(html).not.toContain('since the lock');
    expect(html).not.toContain('$');
  });
});

describe('the verdict', () => {
  const verdict = (seen: typeof voyage, gain: number | null) =>
    renderToStaticMarkup(<Verdict voyage={seen} now={now} gain={gain} kind="token" />);

  it('follows the price while the ship takes people, and the exit when it does not', () => {
    expect(verdict(paid, 0.123)).toContain('12.3% above the captain');
    expect(verdict(paid, null)).toContain('Price not compared');
    expect(verdict({ ...paid, impactBps: null }, 0.123)).toContain('Not known yet');
    const full = verdict({ ...paid, impactBps: 900, boardingOpen: false }, 0.123);
    expect(full).toContain('The lifeboats are full');
    expect(full).toContain('9.0%');
  });
});
