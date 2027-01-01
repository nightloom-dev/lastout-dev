import { expect, it } from 'vitest';
import { heightFor, roomOf } from './picture';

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
