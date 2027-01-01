import type { VoyageView } from '@lastout/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NightCrew, NightHead, titleClock, type Part } from './night';

const HORN = Date.parse('2026-12-20T10:00:00Z');
const voyage = { hornAt: new Date(HORN).toISOString(), headstartSecs: 120, closedAt: null, createdAt: '2026-12-20T09:00:00Z', maxExpiryAt: '2026-12-21T09:00:00Z', autoHornAt: '2026-12-21T08:00:00Z' } as VoyageView;
const me = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const other = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

it.each<[Part, string]>([
  ['aboard', 'You go first'], ['ashore', 'You went first'], ['captain', 'Your crew goes first'], ['guest', 'The crew goes first'],
])('says who goes first to the %s', (part, title) => {
  expect(renderToStaticMarkup(<NightHead voyage={voyage} phase="horn" part={part} now={() => HORN} />)).toContain(title);
});

it('does not read the large clock aloud: the lock says the same in words', () => {
  const html = renderToStaticMarkup(<NightHead voyage={voyage} phase="horn" part="guest" now={() => HORN + 1000} />);
  expect(html).toMatch(/^<div aria-hidden="true">/);
});

it('counts the crew and tells by the clock when each of them left', () => {
  const crew = { aboard: 5, left: 3, exits: [{ wallet: me, at: HORN + 10_000, price: 0.5 }, { wallet: other, at: HORN + 30_000, price: null }] };
  const text = renderToStaticMarkup(<NightCrew voyage={voyage} phase="horn" crew={crew} name="BONK" me={me} />).replace(/<[^>]+>/g, ' ');
  expect(text).toMatch(/3 of 5\s+still aboard BONK/);
  expect(text).toMatch(/1:50\s+you left at \$0\.5/);
  expect(text).toMatch(/1:30\s+7xKX\S+ left\s*$/);
});

it('says so when nobody was aboard, and when the captain can sell', () => {
  const html = renderToStaticMarkup(<NightCrew voyage={voyage} phase="unlocked" crew={{ aboard: 0, left: 0, exits: [] }} name="BONK" />);
  expect(html).toContain('Nobody was aboard BONK');
  expect(html).toContain('The captain can sell from now on.');
});

describe('the countdown in the title of the tab', () => {
  it('gives the title back when the clock stops', () => {
    const page = { title: 'LastOut' };
    const clock = titleClock(page);
    clock.show('1:37 to leave BONK');
    clock.show('1:36 to leave BONK');
    expect(page.title).toBe('1:36 to leave BONK');
    clock.stop();
    expect(page.title).toBe('LastOut');
  });

  it('leaves alone the title of the page opened during the countdown', () => {
    const page = { title: 'LastOut' };
    const clock = titleClock(page);
    clock.show('1:37 to leave BONK');
    page.title = 'Captains';
    clock.stop();
    expect(page.title).toBe('Captains');
  });

  it('gives the new title back even when one more second was written over it', () => {
    const page = { title: 'LastOut' };
    const clock = titleClock(page);
    clock.show('1:37 to leave BONK');
    page.title = 'Captains';
    clock.show('1:36 to leave BONK');
    clock.stop();
    expect(page.title).toBe('Captains');
  });

  it('knows its own words after the browser has tidied their spaces', () => {
    let text = 'LastOut';
    const page = {
      get title() { return text.replace(/\s+/g, ' ').trim(); },
      set title(value: string) { text = value; },
    };
    const clock = titleClock(page);
    clock.show('1:37 to leave  BONK ');
    clock.stop();
    expect(page.title).toBe('LastOut');
  });
});
