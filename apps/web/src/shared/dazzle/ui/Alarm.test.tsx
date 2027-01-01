import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AlarmBand } from './Alarm';

const until = 1_800_000_000_000;
const render = (left: number, props: Partial<ComponentProps<typeof AlarmBand>> = {}) => renderToStaticMarkup(
  <AlarmBand symbol="NVDAx" href="/v/PdaOne" until={until} total={60_000} now={() => until - left} {...props} />,
);

describe('the alarm band', () => {
  it('names the ship, runs the clock and leads to the way out', () => {
    const html = render(42_000);
    expect(html).toContain('role="alert"');
    expect(html).toContain('The NVDAx horn has sounded');
    expect(html).toContain('the captain can’t sell');
    expect(html).toContain('role="timer"');
    expect(html).toMatch(/<a class="alarm-exit" href="\/v\/PdaOne"><b>Leave ship<\/b>/);
    expect(html).toMatch(/href="\/v\/PdaOne">See the ship</);
  });

  it('changes its words at the very moment the captain may sell', () => {
    expect(render(1)).toContain('horn has sounded');
    for (const left of [0, -5_000]) {
      const html = render(left);
      expect(html).toContain('The NVDAx captain can sell now');
      expect(html).toContain('You are still aboard');
      expect(html).toContain('>0:00</p>');
      expect(html).not.toContain('role="timer"');
    }
  });

  it('says what the seat is worth only when that is known', () => {
    expect(render(1, { seat: { paid: 5, worth: 4.89 } })).toContain('Your $5 is worth $4.89');
    expect(render(1)).not.toContain('worth');
  });
});
