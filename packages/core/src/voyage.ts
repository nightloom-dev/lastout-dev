export type VoyagePhase = 'active' | 'horn' | 'unlocked' | 'closed';

/** The part of a `voyages` row that decides the phase. */
export interface VoyageTimes {
  headstartSecs: number;
  autoHornAt: Date;
  /** The captain's own horn; stays null when only the auto-horn sounded. */
  hornAt: Date | null;
  closedAt: Date | null;
}

/** When the horn counts from: the captain's horn or the auto-horn, whichever comes first. */
export function hornTime(v: VoyageTimes): Date {
  return v.hornAt && v.hornAt < v.autoHornAt ? v.hornAt : v.autoHornAt;
}

/** The moment the captain may take the position back. Same formula as `unlock_ts` in the program. */
export function unlockTime(v: VoyageTimes): Date {
  return new Date(hornTime(v).getTime() + v.headstartSecs * 1000);
}

/** The only place that computes the phase: web, worker and the bot all call it. */
export function voyagePhase(v: VoyageTimes, now: Date): VoyagePhase {
  if (v.closedAt) return 'closed';
  if (now >= unlockTime(v)) return 'unlocked';
  return now >= hornTime(v) ? 'horn' : 'active';
}
