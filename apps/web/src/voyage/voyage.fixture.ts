import type { VoyageView } from '@lastout/core';

// A voyage still in play, as the server sends it, for the component tests.
export const now = Date.parse('2027-01-02T12:00:00.000Z');
export const at = (secs: number) => new Date(now + secs * 1000).toISOString();
export const voyage: VoyageView = {
  pda: 'PdaOne', voyageId: '1', captain: 'Capta1n', captainHandle: null, isGenesis: false, mint: 'Mint', mode: 'blitz',
  initialAmount: '1', totalStaked: '1', headstartSecs: 60, createdAt: at(-600), maxExpiryAt: at(3660), hornAt: null,
  autoHornAt: at(3600), closedAt: null, entryPrice: null, impactBps: null, boardingOpen: true,
};
