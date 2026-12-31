import type { VoyageView } from '../api.ts';
import { STOCK_MINTS } from '../constants.ts';
import type { StreamEvent } from '../events.ts';
import stockMints from './stock-mints.json' with { type: 'json' };

/** `getAccountInfo` answers (jsonParsed) for the stock mints, read from mainnet on 2026-12-31. */
export const stockMintAccounts = stockMints;

// The rest is made up: it has the shape of real data and is never shown to users.
const PDA = 'Fixture1111111111111111111111111111111111111';
const CAPTAIN = 'Captain1111111111111111111111111111111111111';
const PASSENGER = 'Passenger11111111111111111111111111111111111';

export const voyageFixture: VoyageView = {
  pda: PDA,
  voyageId: '1',
  captain: CAPTAIN,
  captainHandle: 'genesis',
  isGenesis: true,
  mint: STOCK_MINTS.GOOGL,
  mode: 'conviction',
  initialAmount: '1000000',
  totalStaked: '1000000',
  headstartSecs: 300,
  createdAt: '2027-01-01T00:00:00.000Z',
  maxExpiryAt: '2027-01-02T00:00:00.000Z',
  hornAt: null,
  autoHornAt: '2027-01-01T23:55:00.000Z',
  closedAt: null,
  entryPrice: '190.5',
  impactBps: 40,
  boardingOpen: true,
};

/** One voyage from the start to the captain's exit, in order. */
export const streamFixture: StreamEvent[] = [
  { type: 'voyage_opened', pda: PDA, at: '2027-01-01T00:00:00.000Z' },
  { type: 'trade', pda: PDA, wallet: PASSENGER, side: 'buy', usdc: '1000000', at: '2027-01-01T00:10:00.000Z' },
  { type: 'capacity', pda: PDA, impactBps: 45, boardingOpen: true },
  { type: 'horn', pda: PDA, at: '2027-01-01T01:00:00.000Z', unlockAt: '2027-01-01T01:05:00.000Z', auto: false },
  { type: 'trade', pda: PDA, wallet: PASSENGER, side: 'sell', usdc: '1040000', at: '2027-01-01T01:01:00.000Z' },
  { type: 'captain_exited', pda: PDA, at: '2027-01-01T01:05:30.000Z' },
];
