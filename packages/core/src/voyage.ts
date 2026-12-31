export type VoyagePhase = 'active' | 'horn' | 'unlocked' | 'closed';

/** The times of a voyage, as the `voyages` table stores them. */
export interface VoyageTimes {
  headstartSecs: number;
  maxExpiryAt: Date;
  hornAt: Date | null;
  closedAt: Date | null;
}

/** The moment the horn sounds by itself when the captain stays silent. */
export function autoHornAt(voyage: Pick<VoyageTimes, 'headstartSecs' | 'maxExpiryAt'>): Date {
  return new Date(voyage.maxExpiryAt.getTime() - voyage.headstartSecs * 1000);
}

/** The moment that counts as the horn: the captain's own, or the automatic one if it comes first. */
export function effectiveHornAt(voyage: VoyageTimes): Date {
  const auto = autoHornAt(voyage);
  return voyage.hornAt && voyage.hornAt < auto ? voyage.hornAt : auto;
}

/** The moment from which the captain can withdraw. The same formula as `Voyage::unlock_ts` in the program. */
export function unlockAt(voyage: VoyageTimes): Date {
  return new Date(effectiveHornAt(voyage).getTime() + voyage.headstartSecs * 1000);
}

/** The only place where the status of a voyage is computed. Pass the chain time as `now` where it is known. */
export function voyagePhase(voyage: VoyageTimes, now: Date): VoyagePhase {
  if (voyage.closedAt) return 'closed';
  if (now >= unlockAt(voyage)) return 'unlocked';
  // A horn on the chain counts at once, even if the local clock is behind the block time.
  if (voyage.hornAt || now >= autoHornAt(voyage)) return 'horn';
  return 'active';
}
