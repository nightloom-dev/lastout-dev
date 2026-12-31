import { expect, test } from 'vitest';
import events from '../fixtures/stream-events.json';
import { ApiError, buildInput, errorSchema, issueCardInput, streamEventSchema, unlockTime, voyagePhase, type VoyageTimes } from './index';

const T = (s: string) => new Date(`2027-01-02T${s}Z`);
const silent: VoyageTimes = { headstartSecs: 60, autoHornAt: T('12:59:00'), hornAt: null, closedAt: null };

test('the phase changes exactly on the horn and on the unlock', () => {
  const v = { ...silent, hornAt: T('12:10:00') };
  expect(voyagePhase(v, T('12:09:59'))).toBe('active');
  expect(voyagePhase(v, T('12:10:00'))).toBe('horn');
  expect(voyagePhase(v, T('12:10:59'))).toBe('horn');
  expect(voyagePhase(v, T('12:11:00'))).toBe('unlocked');
  expect(voyagePhase({ ...v, closedAt: T('12:12:00') }, T('12:12:01'))).toBe('closed');
});

test('without a horn the auto-horn starts the headstart', () => {
  expect(voyagePhase(silent, T('12:58:59'))).toBe('active');
  expect(voyagePhase(silent, T('12:59:00'))).toBe('horn');
  expect(unlockTime(silent)).toEqual(T('13:00:00'));
});

test('a horn after the auto-horn does not extend the lock', () => {
  expect(unlockTime({ ...silent, hornAt: T('12:59:30') })).toEqual(T('13:00:00'));
});

test('every recorded event fits the stream schema, and all types are recorded', () => {
  const types = events.map((e) => streamEventSchema.parse(e).type);
  expect(new Set(types)).toEqual(new Set(['voyage_opened', 'stake_added', 'captain_exited', 'horn', 'trade', 'capacity', 'payout']));
});

test('an error has one shape', () => {
  const e = new ApiError(409, 'BOARDING_CLOSED', 'Boarding is closed');
  expect(errorSchema.parse(e.body)).toEqual({ error: { code: 'BOARDING_CLOSED', message: 'Boarding is closed' } });
});

test('amounts are whole positive strings', () => {
  const pda = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const buy = { side: 'buy', wallet: pda, mint: pda, pda, role: 'passenger' };
  expect(buildInput.parse({ ...buy, usdc: '1000000' })).toMatchObject({ usdc: '1000000', role: 'passenger' });
  for (const usdc of [1, '1.5', '-1', '0', '1e6']) expect(buildInput.safeParse({ ...buy, usdc }).success).toBe(false);
});

test('a standard card needs a phone', () => {
  expect(issueCardInput.safeParse({ type: 'online' }).success).toBe(true);
  expect(issueCardInput.safeParse({ type: 'standard' }).success).toBe(false);
  expect(issueCardInput.safeParse({ type: 'standard', phone: '+14155550123' }).success).toBe(true);
});
