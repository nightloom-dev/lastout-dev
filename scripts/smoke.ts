// The full cycle on a small stake: open, horn, an early exit that the program refuses, the exit.
//   npx tsx scripts/smoke.ts --key <file> --mint <address> [--usdc 10] [--yes]
import { HEADSTART_SECS, MICRO_USDC } from '@lastout/core';
import { PASSENGERS_ABOARD } from '@lastout/core/program';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createCaptain, setupFromEnv, stake, type Captain } from './fleet/captain';

const RETRY_MS = 5_000;
/** How long the clock of the chain may lag behind ours before the script gives up. */
const RETRIES = 36;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function smoke(captain: Captain, { mint, usdc, yes }: { mint: string; usdc: bigint; yes: boolean }) {
  const headstartSecs = HEADSTART_SECS.min;
  captain.log(`wallet ${captain.wallet}
plan: lock $${usdc / MICRO_USDC} of ${mint} (buying it unless the wallet holds it), sound the horn, check that an early
withdraw is refused, wait ${headstartSecs} s, withdraw`);
  if (!yes) return captain.log('nothing was sent; add --yes to run the plan');

  const { v, pda } = await captain.open(mint, usdc, { headstartSecs, maxDurationSecs: 900 });
  captain.log(`horn: ${await captain.horn(v)}`);

  const early = JSON.stringify(await captain.withdrawRefusal(v));
  if (!early?.includes(`"Custom":${PASSENGERS_ABOARD}`)) throw new Error(`an early withdraw of ${pda} was not refused: ${early}`);
  captain.log('early withdraw refused, as it should be');

  await pause(headstartSecs * 1000);
  for (let attempt = 1; await captain.withdrawRefusal(v); attempt++) {
    if (attempt === RETRIES) throw new Error(`${pda} is still locked; withdraw it later on ${captain.voyageUrl(pda)}`);
    await pause(RETRY_MS);
  }
  captain.log(`withdraw: ${await captain.withdraw(v)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { key: { type: 'string' }, mint: { type: 'string' }, usdc: { type: 'string', default: '10' }, yes: { type: 'boolean', default: false } },
  });
  if (!values.mint) throw new Error('name the token: --mint <address>');
  await smoke(createCaptain(setupFromEnv(values.key)), { mint: values.mint, usdc: stake(values.usdc), yes: values.yes });
}
