import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MarketToken } from '../shared/market';
import { Choice, TimeLine, timesOf, TokenPicker } from './launch-form';

const NOW = Date.parse('2027-03-01T12:00:00Z');
const nothing = () => {};

describe('the time of a voyage', () => {
  it('sounds the horn early enough for the crew to leave before the captain may sell', () => {
    expect(timesOf(NOW, 180, 1800)).toEqual({ horn: NOW + 27 * 60_000, free: NOW + 30 * 60_000 });
  });

  it('is told in whole sentences to those who do not see the line', () => {
    const html = renderToStaticMarkup(<TimeLine now={NOW} headstart={180} duration={1800} />);
    expect(html).toMatch(/role="img" aria-label="You lock at [^"]+ The horn sounds by itself at [^"]+ The crew has 3 minutes to leave\. You may sell at [^"]+"/);
    expect(html).toContain('crew leaves, 3 min');
  });
});

describe('a choice of a length of time', () => {
  it('shows short words, keeps the full ones as names and marks the chosen one', () => {
    const html = renderToStaticMarkup(
      <Choice name="Head start" options={[[60, '1 minute', '1 min'], [180, '3 minutes', '3 min']]} value={180} onChange={nothing} />,
    );
    expect(html).toContain('role="radiogroup" aria-label="Head start"');
    expect(html).toMatch(/<input[^>]*aria-label="1 minute"(?![^>]*checked)[^>]*>1 min/);
    expect(html).toMatch(/<input[^>]*aria-label="3 minutes"[^>]*checked[^>]*>3 min/);
  });
});

describe('the field of the token', () => {
  const token: MarketToken = { mint: 'mint', symbol: 'MAIDEN', price: 2.5 };
  const field = (chosen: MarketToken | null) => renderToStaticMarkup(
    <TokenPicker list={[token]} query="MAIDEN" token={chosen} lift={false} onType={nothing} onPick={nothing} />,
  );

  it('shows the price of the chosen token only', () => {
    expect(field(token)).toContain('$2.50');
    expect(field(null)).not.toContain('$2.50');
  });

  it('invents no price when the market has none', () => {
    expect(field({ ...token, price: null })).not.toContain('token-price');
  });

  it('keeps the list closed until the field is used', () => {
    expect(field(null)).toContain('aria-expanded="false"');
    expect(field(null)).not.toContain('role="listbox"');
  });
});
