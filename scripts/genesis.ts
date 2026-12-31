// Keeps one voyage of the team running in every named token. A voyage lasts at most seven days and cannot be extended,
// so it is prolonged by opening the next one. Run it at least once a day until the winners are announced.
//   npx tsx scripts/genesis.ts --key <file> [--usdc 10] [--yes] <mint>...
import { HEADSTART_SECS, MICRO_USDC, voyagePhase, type VoyageView } from '@lastout/core';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createCaptain, setupFromEnv, stake, type Captain } from './fleet/captain';

const HOUR_MS = 3_600_000;
const WARN_MS = 24 * HOUR_MS;

const times = (v: VoyageView) => ({
  headstartSecs: v.headstartSecs,
  autoHornAt: new Date(v.autoHornAt),
  hornAt: v.hornAt ? new Date(v.hornAt) : null,
  closedAt: v.closedAt ? new Date(v.closedAt) : null,
});

export async function genesis(captain: Captain, { mints, usdc, yes }: { mints: string[]; usdc: bigint; yes: boolean }) {
  const { voyages, chainTime } = await captain.voyages();
  const now = new Date(chainTime);
  const own = voyages.filter((v) => v.captain === captain.wallet).map((v) => ({ ...v, phase: voyagePhase(times(v), now) }));
  captain.log(`wallet ${captain.wallet}`);

  // Withdrawals go first: the tokens they return are locked again without a new purchase.
  for (const v of own.filter((x) => x.phase === 'unlocked')) {
    captain.log(`plan: withdraw the unlocked voyage ${v.pda}`);
    if (yes) captain.log(`withdraw: ${await captain.withdraw(await captain.voyageRef(v.mint, BigInt(v.voyageId)))}`);
  }

  for (const mint of mints) {
    const left = Math.max(0, ...own.filter((v) => v.mint === mint && v.phase === 'active').map((v) => Date.parse(v.autoHornAt) - now.getTime()));
    if (left > WARN_MS) {
      captain.log(`${mint}: auto-horn in ${Math.floor(left / HOUR_MS)} h, nothing to do`);
      continue;
    }
    if (left) captain.log(`WARNING ${mint}: auto-horn in ${Math.floor(left / HOUR_MS)} h`);
    captain.log(`plan: open a new voyage of $${usdc / MICRO_USDC} in ${mint} (buying the token unless the wallet holds it)`);
    if (yes) await captain.open(mint, usdc, { headstartSecs: HEADSTART_SECS.max });
  }
  if (!yes) captain.log('nothing was sent; add --yes to run the plan');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { key: { type: 'string' }, usdc: { type: 'string', default: '10' }, yes: { type: 'boolean', default: false } },
  });
  if (!positionals.length) throw new Error('name at least one token address');
  await genesis(createCaptain(setupFromEnv(values.key)), { mints: positionals, usdc: stake(values.usdc), yes: values.yes });
}
