import { unlockTime, type VoyageListOutput, type VoyageView } from '@lastout/core';
import { api } from '../shared/api';
import { errorName, simulateWithdraw, voyagePda, voyageRef } from './captain';
import { readMint } from './chain';
import { phaseOf } from './view';

/** A refusal is shown only while the captain is far from being allowed to leave. */
const MARGIN_MS = 3_600_000;
const RECORD_KEY = 'lastout.betrayal';

export interface Betrayal {
  program: string;
  voyage: string;
  code: string;
  logs: string[];
  /** When the simulation ran, by the clock of the chain. */
  at: string;
  /** An earlier run of this browser, shown because no voyage fits now. */
  recorded: boolean;
}

export function fits(v: VoyageView, now: number): boolean {
  const unlock = unlockTime({
    headstartSecs: v.headstartSecs, autoHornAt: new Date(v.autoHornAt), hornAt: v.hornAt ? new Date(v.hornAt) : null, closedAt: null,
  });
  return phaseOf(v, now) === 'active' && unlock.getTime() - now > MARGIN_MS;
}

/**
 * Simulates the captain leaving: on this voyage if there is one and it fits, otherwise on any other that does. Without one the last
 * refusal seen in this browser is returned, or null if there is none.
 */
export async function betray(current: VoyageView | undefined, now: number): Promise<Betrayal | null> {
  const target = current && fits(current, now)
    ? current
    : (await api<VoyageListOutput>('/api/voyages')).voyages.find((v) => fits(v, now));
  if (!target) {
    const saved = localStorage.getItem(RECORD_KEY);
    return saved ? { ...(JSON.parse(saved) as Betrayal), recorded: true } : null;
  }
  const ref = voyageRef(target, await readMint(target.mint));
  const { err, logs } = await simulateWithdraw(ref);
  const result = {
    program: ref.programId.toBase58(), voyage: voyagePda(ref), code: errorName(err), logs,
    at: new Date(now).toISOString(), recorded: false,
  };
  if (result.code === 'PassengersAboard') localStorage.setItem(RECORD_KEY, JSON.stringify(result));
  return result;
}
