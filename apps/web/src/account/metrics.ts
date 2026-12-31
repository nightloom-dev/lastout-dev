import { hornTime, voyagePhase, type VoyagePhase } from '@lastout/core';
import type { trades, voyages } from '@lastout/core/db';

type Voyage = typeof voyages.$inferSelect;
type Trade = typeof trades.$inferSelect;

/** Fewer closed voyages than this say nothing: the captain is shown as new and gets no place. */
const MIN_CLOSED = 3;

export interface VoyageLog {
  pda: string;
  mint: string;
  mode: Voyage['mode'];
  phase: VoyagePhase;
  createdAt: string;
  crew: number;
  /** Null until someone of the crew has sold. In percent, like the rest. */
  crewRoiPercent: number | null;
  /** Did the crew leave at a better price than the captain? `unverified`: the captain sold somewhere else or not yet. */
  exit: 'clean' | 'not_clean' | 'unverified' | null;
  /** The captain's part of all tokens on board; null after the end. */
  skinPercent: number | null;
}
export interface CaptainMetrics {
  closedVoyages: number;
  isNew: boolean;
  crewRoiPercent: number | null;
  cleanExitPercent: number | null;
  verifiedExits: number;
  voyages: VoyageLog[];
}

const percent = (part: bigint, whole: bigint) => (whole > 0n ? Number(part * 10_000n / whole) / 100 : null);
const sum = (rows: Trade[], pick: 'token' | 'usdc') =>
  rows.reduce((n, t) => n + (pick === 'token' ? BigInt(t.tokenAmount ?? 0) : t.usdcAmount ?? 0n), 0n);

/** What the crew paid for the tokens it has sold, by the average purchase price of each wallet, and what it got. */
function realized(crew: Trade[]) {
  let [cost, revenue, held] = [0n, 0n, 0n];
  for (const wallet of new Set(crew.map((t) => t.wallet))) {
    const rows = crew.filter((t) => t.wallet === wallet);
    const [buys, sells] = [rows.filter((t) => t.side === 'buy'), rows.filter((t) => t.side === 'sell')];
    const [bought, sold] = [sum(buys, 'token'), sum(sells, 'token')];
    held += bought > sold ? bought - sold : 0n;
    if (!bought || !sold) continue;
    // Tokens from somewhere else have no known price: only the part bought on the voyage counts.
    const known = sold < bought ? sold : bought;
    cost += sum(buys, 'usdc') * known / bought;
    revenue += sum(sells, 'usdc') * known / sold;
  }
  return { cost, revenue, held };
}

function exitOf(voyage: Voyage, crew: Trade[], captain: Trade[]): VoyageLog['exit'] {
  if (!voyage.closedAt) return null;
  const horn = hornTime(voyage);
  const [ours, theirs] = [captain.filter((t) => t.side === 'sell'), crew.filter((t) => t.side === 'sell' && t.blockTime! >= horn)];
  const [captainTokens, crewTokens] = [sum(ours, 'token'), sum(theirs, 'token')];
  if (!captainTokens || !crewTokens) return 'unverified';
  // Two average prices compared without a division.
  return sum(theirs, 'usdc') * captainTokens > sum(ours, 'usdc') * crewTokens ? 'clean' : 'not_clean';
}

/** All numbers of one captain, from trades that were read from the chain. The captain is not a part of the crew. */
export function captainMetrics(voyages: Voyage[], trades: Trade[], now: Date): CaptainMetrics {
  const total = { cost: 0n, revenue: 0n };
  const log = voyages.map((v): VoyageLog => {
    const mine = trades.filter((t) => t.pda === v.pda && t.status === 'confirmed' && t.blockTime);
    const crew = mine.filter((t) => t.wallet !== v.captain);
    const { cost, revenue, held } = realized(crew);
    total.cost += cost;
    total.revenue += revenue;
    const staked = BigInt(v.totalStaked);
    return {
      pda: v.pda, mint: v.mint, mode: v.mode, phase: voyagePhase(v, now), createdAt: v.createdAt.toISOString(),
      crew: new Set(crew.map((t) => t.wallet)).size,
      crewRoiPercent: percent(revenue - cost, cost),
      exit: exitOf(v, crew, mine.filter((t) => t.wallet === v.captain)),
      skinPercent: v.closedAt ? null : percent(staked, staked + held),
    };
  });
  const closedVoyages = log.filter((v) => v.phase === 'closed').length;
  const verified = log.filter((v) => v.exit === 'clean' || v.exit === 'not_clean');
  return {
    closedVoyages,
    isNew: closedVoyages < MIN_CLOSED,
    crewRoiPercent: percent(total.revenue - total.cost, total.cost),
    cleanExitPercent: percent(BigInt(verified.filter((v) => v.exit === 'clean').length), BigInt(verified.length)),
    verifiedExits: verified.length,
    voyages: log.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}
