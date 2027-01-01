import { unlockTime, voyagePhase, hornTime, type StreamEvent, type VoyageListOutput, type VoyagePhase, type VoyageView } from '@lastout/core';
import { shorten, usd } from '../shared/format';
import type { MarketToken } from '../shared/market';

/** A symbol and a word for every phase: color alone never tells them apart. */
export const PHASE_LABEL: Record<VoyagePhase, string> = {
  active: '● Locked', horn: '▲ Horn sounded', unlocked: '◇ Head start over', closed: '✓ Closed',
};

// Our own route answers in the shape of the contract.
export const parseVoyages = (json: unknown) => {
  const list = json as VoyageListOutput;
  return { voyages: list.voyages, skew: Date.parse(list.chainTime) - Date.now() };
};

export const timesOf = (v: VoyageView) => ({
  headstartSecs: v.headstartSecs,
  autoHornAt: new Date(v.autoHornAt),
  hornAt: v.hornAt ? new Date(v.hornAt) : null,
  closedAt: v.closedAt ? new Date(v.closedAt) : null,
});
export const phaseOf = (v: VoyageView, now: number): VoyagePhase => voyagePhase(timesOf(v), new Date(now));

/** The stored flag only tracks capacity and is not updated once the horn sounds, so the phase is checked too. */
export const isBoardingOpen = (v: VoyageView, now: number): boolean => phaseOf(v, now) === 'active' && v.boardingOpen;

/** What a passenger can still do: board while the server and the chain agree, and get the exit ready after the horn. */
export const tradeState = (v: VoyageView, now: number) => ({
  open: isBoardingOpen(v, now),
  leaving: phaseOf(v, now) !== 'active',
});

/** When the horn sounded, the captain's or the automatic one; null if it had not while the lock was closed. */
export function hornedAt(v: VoyageView, now: number): string | null {
  const horn = hornTime(timesOf(v));
  const end = v.closedAt ? Date.parse(v.closedAt) : now;
  return horn.getTime() <= end ? horn.toISOString() : null;
}

/** `90061000` is `1d 1h`, `65000` is `1m 05s`. */
export function duration(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 86_400) return `${Math.floor(s / 86_400)}d ${Math.floor(s / 3600) % 24}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, '0')}m`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

/** ms to the next step of the voyage: the horn, then the end of the head start. Zero once both are behind. */
export function timeLeft(v: VoyageView, now: number): number {
  const next = phaseOf(v, now) === 'active' ? hornTime(timesOf(v)) : unlockTime(timesOf(v));
  return Math.max(0, next.getTime() - now);
}

export function countdown(v: VoyageView, now: number): string {
  const phase = phaseOf(v, now);
  if (phase === 'active') return `Horn by itself in ${duration(timeLeft(v, now))}`;
  if (phase === 'horn') return `Captain unlocks in ${duration(timeLeft(v, now))}`;
  return phase === 'unlocked' ? 'The captain can leave' : 'The captain has left';
}

const ORDER: Record<VoyagePhase, number> = { active: 0, horn: 1, unlocked: 2, closed: 3 };

/** Voyages still holding a position: locked ones first, then the newest. The first one is the featured voyage. */
export function activeShips(voyages: VoyageView[], now: number): VoyageView[] {
  return voyages
    .filter((v) => !v.closedAt)
    .sort((a, b) => ORDER[phaseOf(a, now)] - ORDER[phaseOf(b, now)] || b.createdAt.localeCompare(a.createdAt));
}

export const captainName = (v: VoyageView) => (v.captainHandle ? `@${v.captainHandle}` : shorten(v.captain));
export const tokenName = (mint: string, tokens: MarketToken[] = []) => tokens.find((t) => t.mint === mint)?.symbol ?? shorten(mint);

export function trending(tokens: MarketToken[], count = 8): MarketToken[] {
  const rank = (t: MarketToken) => t.trendingRank ?? Number.MAX_SAFE_INTEGER;
  return [...tokens].sort((a, b) => rank(a) - rank(b)).slice(0, count);
}

/** The price now against the captain's entry, a share. Null when either of the two is not known. */
export function gainOf(v: VoyageView, tokens: MarketToken[] = []): number | null {
  const [price, entry] = [tokens.find((t) => t.mint === v.mint)?.price, Number(v.entryPrice)];
  return typeof price === 'number' && entry > 0 ? price / entry - 1 : null;
}

export function change(percent: number): string {
  const mark = percent > 0 ? '▲ +' : percent < 0 ? '▼ ' : '';
  return `${mark}${percent.toFixed(1)}%`;
}

export function eventText(e: StreamEvent, voyage: string): string {
  switch (e.type) {
    case 'voyage_opened': return `${voyage}: voyage opened`;
    case 'stake_added': return `${voyage}: captain added to the lock`;
    case 'captain_exited': return `${voyage}: captain left`;
    case 'horn': return `${voyage}: ${e.auto ? 'automatic horn' : 'captain sounded the horn'}`;
    case 'trade': return `${voyage}: ${shorten(e.wallet)} ${e.side === 'buy' ? 'bought' : 'sold'} for ${usd(e.usdc)}`;
    case 'capacity': return `${voyage}: boarding ${e.boardingOpen ? 'open' : 'closed'}`;
    case 'payout': return `${shorten(e.wallet)}: ${usd(e.amount)} paid out to a card`;
  }
}
