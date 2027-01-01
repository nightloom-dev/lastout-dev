import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Boat, float, heightFor, roomOf } from './picture';

const views = [
  { name: 'desk', width: 1056, said: 232, desk: true, side: true },
  { name: 'phone on its side', width: 552, said: 208, desk: false, side: true },
  { name: 'standing phone', width: 390, said: 264, desk: false, side: false },
];

it.each(views)('keeps the chart under the words and inside the picture: $name', ({ width, said, desk, side }) => {
  const height = heightFor(said, desk, side);
  const { box } = roomOf({ width, height, said, desk, side });
  expect(box.top).toBeGreaterThanOrEqual(said);
  expect(box.bottom).toBeGreaterThan(box.top + 50);
  expect(box.bottom).toBeLessThan(height);
  expect(box.x1).toBeLessThan(width);
});

it('lets the bow lean over the pier only when the pier is at the side', () => {
  const size = { width: 800, height: 900, said: 200 };
  expect(roomOf({ ...size, desk: true, side: true }).over).toBe(26);
  expect(roomOf({ ...size, desk: false, side: false })).toMatchObject({ over: 0, phone: true, sky: 200 });
});

it('calls the place a ship only when a ship is drawn there', () => {
  const boat = (sails?: boolean) => renderToStaticMarkup(createElement(Boat, { dock: { current: null }, sails, label: 'The ship of BONK' }));
  expect(boat(true)).toContain('role="img" aria-label="The ship of BONK"');
  for (const html of [boat(false), boat()]) {
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('The ship of BONK');
  }
});

it('gives the next ship a canvas of its own when reduced motion is switched on an open page', () => {
  const inside: object[] = [];
  const done: string[] = [];
  const createElement = () => {
    const canvas = { remove: () => void (done.push('removed'), inside.splice(inside.indexOf(canvas), 1)) };
    return canvas;
  };
  const dock = { ownerDocument: { createElement }, append: (canvas: object) => inside.push(canvas) } as unknown as HTMLElement;
  const sail = (still: boolean) => float(dock, (canvas) => {
    expect(inside).toEqual([canvas]);
    return { canvas, still, dispose: () => done.push('disposed') };
  });

  const moving = sail(false);
  moving.sink();
  expect(done).toEqual(['disposed', 'removed']);
  expect(inside).toHaveLength(0);

  const resting = sail(true);
  expect(resting.ship.canvas).not.toBe(moving.ship.canvas);
  expect(inside[0]).toBe(resting.ship.canvas);
});
