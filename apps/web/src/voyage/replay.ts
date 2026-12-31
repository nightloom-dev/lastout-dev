import type { TradeView, VoyageListOutput, VoyageOutput, VoyagePhase, VoyageView } from '@lastout/core';
import { api } from '../shared/api';
import { shorten, usd } from '../shared/format';
import { hornedAt, phaseOf } from './view';

const STEP_MS = 1_200;

export interface Step {
  at: string;
  /** Null before the lock existed: the captain buys first, and no phase applies yet. */
  phase: VoyagePhase | null;
  text: string;
}

/** What happened on a finished voyage, in order. */
export function replaySteps(voyage: VoyageView, trades: TradeView[]): Step[] {
  const horn = hornedAt(voyage, Date.parse(voyage.closedAt!));
  const events = [
    { at: voyage.createdAt, text: 'The captain locked the position' },
    ...trades.map((t) => ({
      at: t.at,
      text: `${t.role === 'captain' ? 'The captain' : shorten(t.wallet)} ${t.side === 'buy' ? 'bought' : 'sold'} for ${usd(t.usdcAmount)}`,
    })),
    ...(horn ? [{ at: horn, text: 'The horn sounded' }] : []),
    { at: voyage.closedAt!, text: 'The captain left' },
  ];
  return events
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    // The phase of that moment: a filled `closedAt` alone would call every step closed.
    .map((e) => {
      const then = Date.parse(e.at);
      const closed = then >= Date.parse(voyage.closedAt!);
      const locked = then >= Date.parse(voyage.createdAt);
      return { ...e, phase: locked ? phaseOf({ ...voyage, closedAt: closed ? voyage.closedAt : null }, then) : null };
    });
}

/** A finished voyage of our own team from the database: this one if it is such, otherwise the newest; null without any. */
export async function loadReplay(current: VoyageView): Promise<Step[] | null> {
  const finished = (v: VoyageView) => v.isGenesis && v.closedAt !== null;
  // The list comes newest first.
  const pick = finished(current) ? current : (await api<VoyageListOutput>('/api/voyages')).voyages.find(finished);
  if (!pick) return null;
  const { voyage, trades } = await api<VoyageOutput>(`/api/voyages/${encodeURIComponent(pick.pda)}`);
  return replaySteps(voyage, trades);
}

/** Shows one more step at a time, the first one at once. */
export function playReplay(count: number, show: (shown: number) => void): () => void {
  let shown = 1;
  show(shown);
  const timer = setInterval(() => {
    if (shown >= count) clearInterval(timer);
    else show(++shown);
  }, STEP_MS);
  return () => clearInterval(timer);
}
