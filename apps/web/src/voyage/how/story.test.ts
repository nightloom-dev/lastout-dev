import { HEADSTART_SECS, STAKE } from '@lastout/core';
import { describe, expect, it } from 'vitest';
import { MAX_DRIFT } from '../../shared/dazzle/engine/pattern';
import { describe as inWords, dialAt, FULL, HEADSTART, LENGTH, LOOSE, PARTS, PLACES, STAKE_USD, toldAt, TUGS } from './story';

const steps = Array.from({ length: 501 }, (_, i) => i / 500);

describe('one voyage on the dial of /how', () => {
  it('has its parts in order, and every handle inside its own part', () => {
    PARTS.forEach((p, i) => {
      if (i) expect(p.from).toBeGreaterThan(PARTS[i - 1]!.from);
      expect(toldAt(p.at).part).toBe(p);
      expect(toldAt(p.from).part).toBe(p);
      for (const lines of p.splits) expect(lines.join(' ')).toBe(p.title.toUpperCase());
    });
  });

  it('is an example the program would accept', () => {
    expect(BigInt(STAKE_USD) * 1_000_000n).toBeGreaterThanOrEqual(STAKE.min);
    expect(BigInt(STAKE_USD) * 1_000_000n).toBeLessThanOrEqual(STAKE.max);
    expect(HEADSTART).toBeGreaterThanOrEqual(HEADSTART_SECS.min);
    expect(HEADSTART).toBeLessThanOrEqual(HEADSTART_SECS.max);
  });

  it('writes the limits as the rest of the site does', () => {
    const text = PARTS.map((p) => p.text).join(' ');
    for (const words of ['$10 to $500', 'From $1.', '1 to 10 minutes', '80% of our fee', 'virtual card']) expect(text).toContain(words);
  });

  it('takes nobody aboard before the lock is shut, and nobody after the horn', () => {
    let before = 0;
    for (const v of steps) {
      const t = toldAt(v);
      if (!t.locked) expect(t).toMatchObject({ aboard: 0, dark: false, you: false });
      if (t.part.moment === 'lock') expect(t.aboard).toBe(0);
      if (t.dark) expect(t.fill).toBeLessThanOrEqual(before);
      before = t.fill;
    }
    expect(toldAt(0.6).aboard).toBe(Math.round(FULL * PLACES));
  });

  it('lets the captain go only when nobody else is aboard and the time is up', () => {
    for (const v of steps) {
      const t = toldAt(v);
      if (t.forsaken) expect(t).toMatchObject({ aboard: 0, left: 0, you: false, dark: true });
    }
    expect(toldAt(1).forsaken).toBe(true);
  });

  it('lets you go before the crew', () => {
    const gone = steps.find((v) => v > 0.6 && !toldAt(v).you)!;
    expect(toldAt(gone).aboard).toBeGreaterThan(PLACES * FULL * 0.8);
  });

  it('says what the picture shows', () => {
    expect(toldAt(0).says).toBe('nothing is locked');
    expect(toldAt(0.2).says).toBe('$420 locked');
    expect(toldAt(0.6).says).toBe(`2:00 to leave, ${Math.round(FULL * PLACES)} aboard`);
    expect(toldAt(1).says).toBe('the captain is off');
    for (const v of steps) expect(inWords(toldAt(v))).not.toMatch(/undefined|NaN/);
  });

  it('turns itself from one end to the other and never back', () => {
    expect(dialAt(0)).toBe(0);
    expect(dialAt(LENGTH)).toBe(1);
    let before = 0;
    for (let s = 0; s <= LENGTH + 1; s += 0.05) {
      const v = dialAt(s);
      expect(v).toBeGreaterThanOrEqual(before);
      before = v;
    }
  });

  it('flashes less than three times a second when the captain pulls', () => {
    // Stripes run only as far as the paint has come off: the painter takes one times the other.
    const run = (pull: number) => pull * LOOSE * pull;
    let [turns, before] = [0, 0];
    for (const [pull] of [...TUGS, [0] as const]) {
      turns += Math.abs(run(pull) - before);
      before = run(pull);
    }
    expect(turns * MAX_DRIFT).toBeLessThan(3);
  });
});
