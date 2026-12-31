import { describe, expect, test } from 'vitest';
import { autoHornAt, unlockAt, voyagePhase, type VoyageTimes } from './voyage.ts';

const at = (secs: number) => new Date(Date.UTC(2027, 0, 1) + secs * 1000);
// One hour long, a headstart of five minutes: the automatic horn is at 3300.
const silent: VoyageTimes = { headstartSecs: 300, maxExpiryAt: at(3600), hornAt: null, closedAt: null };
const sounded: VoyageTimes = { ...silent, hornAt: at(1000) };

describe('voyage times', () => {
  test('without a horn the captain is free at the expiry', () => {
    expect(autoHornAt(silent)).toEqual(at(3300));
    expect(unlockAt(silent)).toEqual(at(3600));
  });

  test('a horn starts the headstart', () => {
    expect(unlockAt(sounded)).toEqual(at(1300));
  });

  test('a horn right before the automatic one still gives the full headstart', () => {
    expect(unlockAt({ ...silent, hornAt: at(3290) })).toEqual(at(3590));
  });

  test('a horn recorded after the automatic one does not move the unlock', () => {
    expect(unlockAt({ ...silent, hornAt: at(3400) })).toEqual(at(3600));
  });
});

describe('voyage phase', () => {
  test.each([
    ['before any horn', silent, 3299, 'active'],
    ['at the automatic horn', silent, 3300, 'horn'],
    ['at the expiry', silent, 3600, 'unlocked'],
    ['right after the horn', sounded, 1000, 'horn'],
    ['while the local clock is behind the horn', sounded, 995, 'horn'],
    ['a second before the unlock', sounded, 1299, 'horn'],
    ['at the unlock', sounded, 1300, 'unlocked'],
    ['after the exit', { ...sounded, closedAt: at(1400) }, 1500, 'closed'],
  ] as const)('%s', (_name, voyage, now, phase) => {
    expect(voyagePhase(voyage, at(now))).toBe(phase);
  });
});
